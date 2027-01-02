-- 20-question diagnostic, with provisional medium substitution in biology/ecology.
BEGIN;
DO $guard$
BEGIN
 IF md5(pg_get_functiondef('tahsili.learning_action(uuid,text,jsonb)'::regprocedure)) <> '38fa77367f3706bbc984c7c13c917571' THEN
   RAISE EXCEPTION 'Learning function changed: inspect before migration';
 END IF;
END $guard$;
CREATE OR REPLACE FUNCTION tahsili.diagnostic20_bucket(s text,m jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'pg_catalog' AS $bucket$
 SELECT CASE WHEN s IN ('math','physics','chemistry') AND m->>'grade' IN ('1','2','3') THEN m->>'grade'
 WHEN s='biology' AND m->>'grade'='1' THEN '1'
 WHEN s='biology' AND m->>'grade'='2' AND m->>'unit' IN ('شوكيات الجلد واللافقاريات الحبلية','الأسماك والبرمائيات','الزواحف والطيور','الثدييات','مقدمة في النباتات','تركيب النبات ووظائف أجزائه','التكاثر في النباتات الزهرية','تركيب الخلية ووظائفها','الطاقة الخلوية') THEN '2-1'
 WHEN s='biology' AND m->>'grade'='2' AND m->>'unit' IN ('الجهاز الهيكلي والجهاز العضلي','الجهاز العصبي','أجهزة الدوران والتنفس والإخراج','الجهاز الهضمي وجهاز الغدد الصم','التكاثر والنمو في الإنسان','جهاز المناعة','التكاثر الخلوي','التكاثر الجنسي والوراثة','الوراثة المعقدة والوراثة البشرية','الوراثة الجزيئية') THEN '2-2'
 WHEN s='ecology' AND m->>'grade'='1' AND m->>'unit' IN ('مبادئ علم البيئة','المجتمعات والمناطق الحيوية','علم بيئة الجماعات الحيوية','التنوع الحيوي','سلوك الحيوان') THEN m->>'unit'
 ELSE NULL END;
$bucket$;
CREATE OR REPLACE FUNCTION tahsili.diagnostic20_pick(school uuid,seed text)
RETURNS TABLE(question_id uuid,subject text,bucket text,difficulty text,slot integer)
LANGUAGE sql STABLE SET search_path TO 'pg_catalog' AS $pick$
 WITH candidates AS MATERIALIZED (
  SELECT q.id,q.subject,tahsili.diagnostic20_bucket(q.subject,q.bank_meta) AS bucket,
   q.bank_meta->>'difficulty' AS difficulty,
   coalesce(nullif(btrim(q.bank_meta->>'subskill'),''),q.skill) AS skill_key,
   md5(seed||q.id::text) AS ordering
  FROM tahsili.questions q WHERE q.school_id=school AND q.status='approved'
 ), rules(subject,bucket,difficulty,quota,base) AS (
  SELECT x.s,y.b,y.d,y.n,y.base FROM (VALUES ('math'),('physics'),('chemistry')) x(s)
  CROSS JOIN (VALUES ('1','easy',1,0),('2','hard',1,1),('3','medium',2,2)) y(b,d,n,base)
  UNION ALL VALUES ('biology','1','easy',1,0),('biology','2-1','medium',1,1),('biology','2-2','medium',2,2)
 ), distinct_skills AS (
  SELECT DISTINCT ON (c.subject,c.bucket,c.difficulty,c.skill_key) c.*
  FROM candidates c JOIN rules r USING(subject,bucket,difficulty)
  ORDER BY c.subject,c.bucket,c.difficulty,c.skill_key,c.ordering
 ), ranked AS (
  SELECT c.*,row_number() OVER(PARTITION BY c.subject,c.bucket,c.difficulty ORDER BY c.ordering) rn
  FROM distinct_skills c
 ), ordinary AS (
  SELECT c.id,c.subject,c.bucket,c.difficulty,(r.base+c.rn)::int AS slot
  FROM ranked c JOIN rules r USING(subject,bucket,difficulty) WHERE c.rn<=r.quota
 ), eco_medium AS (
  SELECT DISTINCT ON (c.bucket) c.* FROM candidates c
  WHERE c.subject='ecology' AND c.bucket IS NOT NULL AND c.difficulty='medium'
  ORDER BY c.bucket,c.ordering
 ), eco_easy AS (
  SELECT c.* FROM candidates c WHERE c.subject='ecology' AND c.bucket IS NOT NULL AND c.difficulty='easy'
   AND (SELECT count(*) FROM eco_medium m WHERE m.bucket<>c.bucket)>=3
  ORDER BY c.ordering LIMIT 1
 ), eco_m AS (
  SELECT m.* FROM eco_medium m CROSS JOIN eco_easy e WHERE m.bucket<>e.bucket
  ORDER BY m.ordering LIMIT 3
 )
 SELECT o.id,o.subject,o.bucket,o.difficulty,o.slot FROM ordinary o
 UNION ALL SELECT e.id,e.subject,e.bucket,e.difficulty,1 FROM eco_easy e
 UNION ALL SELECT m.id,m.subject,m.bucket,m.difficulty,(1+row_number() OVER(ORDER BY m.ordering))::int FROM eco_m m;
$pick$;

REVOKE EXECUTE ON FUNCTION tahsili.diagnostic20_pick(uuid,text) FROM PUBLIC;
CREATE OR REPLACE FUNCTION tahsili.learning_action(p_actor uuid, p_action text, p_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE a tahsili.accounts%ROWTYPE; t tahsili.attempts%ROWTYPE; k text; s text;
  ready boolean; item_count integer; n integer; chosen integer; out_json jsonb; did uuid;
BEGIN
 SELECT * INTO a FROM tahsili.accounts WHERE id=p_actor AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_action='staff_report' THEN
  IF a.role NOT IN ('admin','deputy','teacher') THEN RETURN jsonb_build_object('error','forbidden'); END IF;
  RETURN (WITH visible AS (
     SELECT u.id FROM tahsili.accounts u WHERE u.school_id=a.school_id AND u.role='student' AND u.status='active'
       AND (a.role IN ('admin','deputy','teacher') OR EXISTS (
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
      'balancedReady',tahsili.balanced_bank_ready(a.school_id),'diagnosticPlan',20,
      'diagnosticReady',(SELECT count(*)=20 FROM tahsili.diagnostic20_pick(a.school_id,'readiness')),
      'diagnosticCoverage',(SELECT coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb) FROM (SELECT subject,bucket,difficulty,count(*) total FROM tahsili.diagnostic20_pick(a.school_id,'readiness') GROUP BY 1,2,3) c),'gradeCoverage',(SELECT coalesce(jsonb_agg(to_jsonb(gr)),'[]'::jsonb) FROM (SELECT subject,bank_meta->>'grade' grade,count(*) total FROM tahsili.questions WHERE school_id=a.school_id AND status='approved' GROUP BY 1,2) gr),'bank',(SELECT coalesce(jsonb_agg(jsonb_build_object('subject',subject,'available',cnt)),'[]'::jsonb) FROM (SELECT subject,count(*) cnt FROM tahsili.questions WHERE school_id=a.school_id AND status='approved' GROUP BY subject) q),
      'classes',(SELECT count(*) FROM tahsili.classes c WHERE c.school_id=a.school_id AND (a.role IN ('admin','deputy','teacher') OR EXISTS(SELECT 1 FROM tahsili.class_memberships m WHERE m.class_id=c.id AND m.account_id=a.id AND m.school_id=a.school_id)))));
 END IF;
 IF a.role<>'student' THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 SELECT id INTO did FROM tahsili.attempts WHERE student_id=a.id AND school_id=a.school_id AND kind='diagnostic' AND status='completed';
 IF p_action='status' THEN
   SELECT count(*)=20 INTO ready FROM tahsili.diagnostic20_pick(a.school_id,'readiness');
   RETURN jsonb_build_object('diagnosticPlan',20,'diagnosticReady',ready,'diagnosticCompleted',did IS NOT NULL,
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
   ELSIF k='diagnostic' THEN
     SELECT count(*)=20 INTO ready FROM tahsili.diagnostic20_pick(a.school_id,'readiness');
   ELSE
     SELECT tahsili.balanced_bank_ready(a.school_id) INTO ready;
   END IF;
   IF NOT ready THEN RETURN jsonb_build_object('error','bank_not_ready'); END IF;
   INSERT INTO tahsili.attempts(student_id,school_id,kind) VALUES(a.id,a.school_id,k) RETURNING * INTO t;
   IF k='diagnostic' THEN
     INSERT INTO tahsili.attempt_items(attempt_id,position,question_id,subject,skill,prompt,options,correct,explanation)
     SELECT t.id,row_number() OVER(ORDER BY CASE q.subject WHEN 'math' THEN 1 WHEN 'physics' THEN 2 WHEN 'chemistry' THEN 3 WHEN 'biology' THEN 4 ELSE 5 END,p.slot)::smallint,q.id,q.subject,q.skill,q.prompt,q.options,q.correct,q.explanation
     FROM tahsili.diagnostic20_pick(a.school_id,t.id::text) p
     JOIN tahsili.questions q ON q.id=p.question_id AND q.school_id=a.school_id AND q.status='approved';
   ELSE
   INSERT INTO tahsili.attempt_items(attempt_id,position,question_id,subject,skill,prompt,options,correct,explanation)
     SELECT t.id,row_number() OVER(ORDER BY CASE subject WHEN 'math' THEN 1 WHEN 'physics' THEN 2 WHEN 'chemistry' THEN 3 WHEN 'biology' THEN 4 ELSE 5 END,rank)::smallint,id,subject,skill,prompt,options,correct,explanation
     FROM (SELECT q.*,row_number() OVER(PARTITION BY subject, CASE WHEN k='practice' THEN 'practice' WHEN q.bank_meta->>'grade'='3' THEN 'upper' ELSE 'lower' END ORDER BY CASE WHEN k='practice' AND EXISTS(SELECT 1 FROM tahsili.attempt_items pi JOIN tahsili.attempts pa ON pa.id=pi.attempt_id WHERE pa.student_id=a.id AND pa.school_id=a.school_id AND pa.status='completed' AND pi.question_id=q.id AND pi.answer IS DISTINCT FROM pi.correct AND NOT EXISTS(SELECT 1 FROM tahsili.attempt_items ci JOIN tahsili.attempts ca ON ca.id=ci.attempt_id WHERE ca.student_id=a.id AND ca.school_id=a.school_id AND ca.status='completed' AND ci.question_id=q.id AND ci.answer=ci.correct AND ca.completed_at>pa.completed_at)) THEN 0 ELSE 1 END, random()) rank FROM tahsili.questions q
       WHERE school_id=a.school_id AND status='approved' AND (k<>'practice' OR subject=s)) chosen
     WHERE rank<=CASE WHEN k='practice' THEN 10 ELSE 6 END;
   END IF;
   GET DIAGNOSTICS item_count=ROW_COUNT;
   IF item_count<>(CASE WHEN k='practice' THEN 10 WHEN k='diagnostic' THEN 20 ELSE 60 END) THEN RAISE EXCEPTION 'bank changed concurrently'; END IF;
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
     RETURN jsonb_build_object('attemptId',t.id,'kind',t.kind,'items',(SELECT jsonb_agg(jsonb_build_object('position',position,'subject',subject,'prompt',prompt,'options',options,'answer',answer,'diagram',bank_meta->>'diagram','hint',CASE WHEN t.kind='practice' THEN bank_meta->>'hint' ELSE NULL END,'feedbackOpened',feedback_opened) ORDER BY position) FROM tahsili.attempt_items WHERE attempt_id=t.id));
   ELSE
     IF t.status<>'completed' THEN RETURN jsonb_build_object('error','unfinished'); END IF;
     RETURN jsonb_build_object('attemptId',t.id,'kind',t.kind,
       'total',(SELECT count(*) FROM tahsili.attempt_items WHERE attempt_id=t.id),
       'correct',(SELECT count(*) FROM tahsili.attempt_items WHERE attempt_id=t.id AND answer=correct),
       'subjects',(SELECT jsonb_agg(jsonb_build_object('subject',subject,'total',total,'correct',correct) ORDER BY CASE subject WHEN 'math' THEN 1 WHEN 'physics' THEN 2 WHEN 'chemistry' THEN 3 WHEN 'biology' THEN 4 ELSE 5 END) FROM (SELECT subject,count(*) total,count(*) FILTER(WHERE answer=correct) correct FROM tahsili.attempt_items WHERE attempt_id=t.id GROUP BY subject) q),
       'skills',(SELECT jsonb_agg(jsonb_build_object('subject',subject,'skill',skill,'total',total,'correct',correct) ORDER BY subject,skill) FROM (SELECT subject,skill,count(*) total,count(*) FILTER(WHERE answer=correct) correct FROM tahsili.attempt_items WHERE attempt_id=t.id GROUP BY subject,skill) q),
       'recommendedSubject',(SELECT subject FROM tahsili.attempt_items WHERE attempt_id=t.id GROUP BY subject ORDER BY count(*) FILTER(WHERE answer=correct)::numeric/count(*),subject LIMIT 1),
       'review',(SELECT jsonb_agg(jsonb_build_object('position',position,'subject',subject,'prompt',prompt,'options',options,'answer',answer,'correct',correct,'explanation',explanation,'meta',bank_meta,'diagram',bank_meta->>'diagram') ORDER BY position) FROM tahsili.attempt_items WHERE attempt_id=t.id));
   END IF;
 END IF;
 RETURN jsonb_build_object('error','invalid_request');
END;
$function$
;
COMMIT;
