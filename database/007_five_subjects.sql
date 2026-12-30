-- Five subjects; retain 60 items for diagnostic and mock, 12 per subject. No data inserted.
BEGIN;
ALTER TABLE tahsili.questions DROP CONSTRAINT questions_subject_check;
ALTER TABLE tahsili.questions ADD CONSTRAINT questions_subject_check CHECK(subject IN ('math','physics','chemistry','biology','ecology'));
ALTER TABLE tahsili.attempt_items ADD CONSTRAINT attempt_items_subject_check CHECK(subject IN ('math','physics','chemistry','biology','ecology'));

CREATE OR REPLACE FUNCTION tahsili.learning_action(p_actor uuid,p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE a tahsili.accounts%ROWTYPE; t tahsili.attempts%ROWTYPE; k text; s text;
  ready boolean; item_count integer; n integer; chosen integer; out_json jsonb; did uuid;
BEGIN
 SELECT * INTO a FROM tahsili.accounts WHERE id=p_actor AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_action='staff_report' THEN
  IF a.role NOT IN ('admin','deputy','teacher') THEN RETURN jsonb_build_object('error','forbidden'); END IF;
  RETURN (WITH visible AS (
     SELECT u.id FROM tahsili.accounts u WHERE u.school_id=a.school_id AND u.role='student' AND u.status='active'
       AND (a.role IN ('admin','deputy') OR EXISTS (
         SELECT 1 FROM tahsili.class_memberships m JOIN tahsili.class_memberships x ON x.class_id=m.class_id AND x.school_id=m.school_id
         WHERE m.account_id=a.id AND x.account_id=u.id AND m.school_id=a.school_id AND m.role='teacher' AND x.role='student'))
   ), scores AS (
     SELECT z.student_id,count(i.position) AS total,count(*) FILTER(WHERE i.answer=i.correct) AS correct
     FROM tahsili.attempts z JOIN visible v ON v.id=z.student_id JOIN tahsili.attempt_items i ON i.attempt_id=z.id
     WHERE z.school_id=a.school_id AND z.kind='diagnostic' AND z.status='completed' GROUP BY z.student_id
   ) SELECT jsonb_build_object('students',(SELECT count(*) FROM visible),'diagnosed',(SELECT count(*) FROM scores),
      'averagePercent',(SELECT round(avg(100.0*correct/nullif(total,0)),1) FROM scores),
      'subjectPerformance',(SELECT coalesce(jsonb_agg(jsonb_build_object('subject',subject,'total',total,'correct',correct) ORDER BY CASE subject WHEN 'math' THEN 1 WHEN 'physics' THEN 2 WHEN 'chemistry' THEN 3 WHEN 'biology' THEN 4 ELSE 5 END),'[]'::jsonb)
        FROM (SELECT i.subject,count(*) total,count(*) FILTER(WHERE i.answer=i.correct) correct FROM tahsili.attempts z JOIN visible v ON v.id=z.student_id JOIN tahsili.attempt_items i ON i.attempt_id=z.id WHERE z.school_id=a.school_id AND z.kind='diagnostic' AND z.status='completed' GROUP BY i.subject) ss),
      'bank',(SELECT coalesce(jsonb_agg(jsonb_build_object('subject',subject,'available',cnt)),'[]'::jsonb) FROM (SELECT subject,count(*) cnt FROM tahsili.questions WHERE school_id=a.school_id AND status='approved' GROUP BY subject) q),
      'classes',(SELECT count(*) FROM tahsili.classes c WHERE c.school_id=a.school_id AND (a.role IN ('admin','deputy') OR EXISTS(SELECT 1 FROM tahsili.class_memberships m WHERE m.class_id=c.id AND m.account_id=a.id AND m.school_id=a.school_id)))));
 END IF;
 IF a.role<>'student' THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 SELECT id INTO did FROM tahsili.attempts WHERE student_id=a.id AND school_id=a.school_id AND kind='diagnostic' AND status='completed';
 IF p_action='status' THEN
   SELECT count(*)=5 INTO ready FROM (SELECT subject FROM tahsili.questions WHERE school_id=a.school_id AND status='approved' GROUP BY subject HAVING count(*)>=12) q;
   RETURN jsonb_build_object('diagnosticReady',ready,'diagnosticCompleted',did IS NOT NULL,
     'diagnosticId',did,'openAttempt',(SELECT id FROM tahsili.attempts WHERE student_id=a.id AND school_id=a.school_id AND status='in_progress'),
     'completedCount',(SELECT count(*) FROM tahsili.attempts WHERE student_id=a.id AND school_id=a.school_id AND status='completed'),
     'subjects',(SELECT coalesce(jsonb_agg(jsonb_build_object('subject',subject,'available',cnt) ORDER BY subject),'[]'::jsonb) FROM (SELECT subject,count(*) cnt FROM tahsili.questions WHERE school_id=a.school_id AND status='approved' GROUP BY subject) q));
 ELSIF p_action='start' THEN
   k:=p_payload->>'kind'; s:=p_payload->>'subject';
   IF k IS NULL OR k NOT IN ('diagnostic','practice','mock') THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
   SELECT * INTO t FROM tahsili.attempts WHERE student_id=a.id AND school_id=a.school_id AND status='in_progress';
   IF FOUND THEN RETURN jsonb_build_object('attemptId',t.id,'resumed',true); END IF;
   IF k='diagnostic' AND did IS NOT NULL THEN RETURN jsonb_build_object('error','diagnostic_completed'); END IF;
   IF k<>'diagnostic' AND did IS NULL THEN RETURN jsonb_build_object('error','diagnostic_required'); END IF;
   IF k='practice' THEN
     IF s IS NULL OR s NOT IN ('math','physics','chemistry','biology','ecology') THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
     SELECT count(*)>=10 INTO ready FROM tahsili.questions WHERE school_id=a.school_id AND subject=s AND status='approved';
   ELSE
     SELECT count(*)=5 INTO ready FROM (SELECT subject FROM tahsili.questions WHERE school_id=a.school_id AND status='approved' GROUP BY subject HAVING count(*)>=12) q;
   END IF;
   IF NOT ready THEN RETURN jsonb_build_object('error','bank_not_ready'); END IF;
   INSERT INTO tahsili.attempts(student_id,school_id,kind) VALUES(a.id,a.school_id,k) RETURNING * INTO t;
   INSERT INTO tahsili.attempt_items(attempt_id,position,question_id,subject,skill,prompt,options,correct,explanation)
     SELECT t.id,row_number() OVER(ORDER BY CASE subject WHEN 'math' THEN 1 WHEN 'physics' THEN 2 WHEN 'chemistry' THEN 3 WHEN 'biology' THEN 4 ELSE 5 END,rank)::smallint,id,subject,skill,prompt,options,correct,explanation
     FROM (SELECT q.*,row_number() OVER(PARTITION BY subject ORDER BY random()) rank FROM tahsili.questions q
       WHERE school_id=a.school_id AND status='approved' AND (k<>'practice' OR subject=s)) chosen
     WHERE rank<=CASE WHEN k='practice' THEN 10 ELSE 12 END;
   GET DIAGNOSTICS item_count=ROW_COUNT;
   IF item_count<>(CASE WHEN k='practice' THEN 10 ELSE 60 END) THEN RAISE EXCEPTION 'bank changed concurrently'; END IF;
   INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(a.id,'attempt_started','attempt',t.id);
   RETURN jsonb_build_object('attemptId',t.id,'resumed',false);
 ELSIF p_action IN ('attempt','answer','finish','result') THEN
   IF coalesce(p_payload->>'attemptId','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
   SELECT * INTO t FROM tahsili.attempts WHERE id=(p_payload->>'attemptId')::uuid AND student_id=a.id AND school_id=a.school_id FOR UPDATE;
   IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
   IF p_action='answer' THEN
     IF t.status<>'in_progress' THEN RETURN jsonb_build_object('error','attempt_closed'); END IF;
     IF coalesce(p_payload->>'position','') !~ '^([1-9]|[1-5][0-9]|60)$' OR coalesce(p_payload->>'choice','') !~ '^[1-4]$' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
     n:=(p_payload->>'position')::int; chosen:=(p_payload->>'choice')::int;
     UPDATE tahsili.attempt_items SET answer=chosen WHERE attempt_id=t.id AND position=n;
     IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
     RETURN jsonb_build_object('saved',true);
   ELSIF p_action='finish' THEN
     IF t.status='in_progress' THEN
       IF EXISTS(SELECT 1 FROM tahsili.attempt_items WHERE attempt_id=t.id AND answer IS NULL) THEN RETURN jsonb_build_object('error','unfinished'); END IF;
       UPDATE tahsili.attempts SET status='completed',completed_at=now() WHERE id=t.id;
       INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(a.id,'attempt_completed','attempt',t.id);
     END IF;
     RETURN jsonb_build_object('completed',true,'attemptId',t.id);
   ELSIF p_action='attempt' THEN
     IF t.status<>'in_progress' THEN RETURN jsonb_build_object('error','attempt_closed'); END IF;
     RETURN jsonb_build_object('attemptId',t.id,'kind',t.kind,'items',(SELECT jsonb_agg(jsonb_build_object('position',position,'subject',subject,'prompt',prompt,'options',options,'answer',answer) ORDER BY position) FROM tahsili.attempt_items WHERE attempt_id=t.id));
   ELSE
     IF t.status<>'completed' THEN RETURN jsonb_build_object('error','unfinished'); END IF;
     RETURN jsonb_build_object('attemptId',t.id,'kind',t.kind,
       'total',(SELECT count(*) FROM tahsili.attempt_items WHERE attempt_id=t.id),
       'correct',(SELECT count(*) FROM tahsili.attempt_items WHERE attempt_id=t.id AND answer=correct),
       'subjects',(SELECT jsonb_agg(jsonb_build_object('subject',subject,'total',total,'correct',correct) ORDER BY CASE subject WHEN 'math' THEN 1 WHEN 'physics' THEN 2 WHEN 'chemistry' THEN 3 WHEN 'biology' THEN 4 ELSE 5 END) FROM (SELECT subject,count(*) total,count(*) FILTER(WHERE answer=correct) correct FROM tahsili.attempt_items WHERE attempt_id=t.id GROUP BY subject) q),
       'skills',(SELECT jsonb_agg(jsonb_build_object('subject',subject,'skill',skill,'total',total,'correct',correct) ORDER BY subject,skill) FROM (SELECT subject,skill,count(*) total,count(*) FILTER(WHERE answer=correct) correct FROM tahsili.attempt_items WHERE attempt_id=t.id GROUP BY subject,skill) q),
       'recommendedSubject',(SELECT subject FROM tahsili.attempt_items WHERE attempt_id=t.id GROUP BY subject ORDER BY count(*) FILTER(WHERE answer=correct)::numeric/count(*),subject LIMIT 1),
       'review',(SELECT jsonb_agg(jsonb_build_object('position',position,'prompt',prompt,'options',options,'answer',answer,'correct',correct,'explanation',explanation) ORDER BY position) FROM tahsili.attempt_items WHERE attempt_id=t.id));
   END IF;
 END IF;
 RETURN jsonb_build_object('error','invalid_request');
END;
$fn$;
REVOKE ALL ON FUNCTION tahsili.learning_action(uuid,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tahsili.learning_action(uuid,text,jsonb) TO tahsili_runtime;
COMMIT;
