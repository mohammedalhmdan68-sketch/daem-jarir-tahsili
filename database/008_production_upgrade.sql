-- Atomic production upgrade. Only run after verified baseline.
BEGIN;
DO $pre$ BEGIN IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='tahsili' AND c.relkind='r' AND c.relrowsecurity)<>5 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='tahsili_runtime') OR EXISTS(SELECT 1 FROM tahsili.accounts) OR NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='neon_auth') THEN RAISE EXCEPTION 'Unexpected production baseline'; END IF; END; $pre$;
-- 002_runtime_role.sql
-- Review only: run as the schema owner after taking an isolated test branch.
-- No passwords, student data, or question data in this migration.

CREATE ROLE tahsili_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
REVOKE ALL ON SCHEMA tahsili FROM tahsili_runtime;
REVOKE ALL ON ALL TABLES IN SCHEMA tahsili FROM tahsili_runtime;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA tahsili FROM tahsili_runtime;

-- Only a minimal server-side lookup may bypass the initial deny-by-default policies.
-- This function is NOT an authentication mechanism; callers must verify the subject first.
CREATE FUNCTION tahsili.lookup_active_account(p_subject text)
RETURNS TABLE(id uuid, school_id uuid, auth_subject text, role text, status text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT a.id, a.school_id, a.auth_subject, a.role, a.status
  FROM tahsili.accounts AS a
  WHERE a.auth_subject = p_subject
    AND a.status = 'active'
    AND length(p_subject) BETWEEN 1 AND 512
$function$;

REVOKE ALL ON FUNCTION tahsili.lookup_active_account(text) FROM PUBLIC;
GRANT USAGE ON SCHEMA tahsili TO tahsili_runtime;
GRANT EXECUTE ON FUNCTION tahsili.lookup_active_account(text) TO tahsili_runtime;

-- 003_learning.sql
-- Apply only to the isolated Tahsili review branch first. No question or roster rows inserted.

CREATE TABLE tahsili.questions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 school_id uuid NOT NULL REFERENCES tahsili.schools(id),
 subject text NOT NULL CHECK(subject IN ('math','physics','chemistry','biology')),
 skill text NOT NULL CHECK(length(trim(skill)) BETWEEN 1 AND 150),
 prompt text NOT NULL CHECK(length(trim(prompt)) BETWEEN 1 AND 10000),
 options text[] NOT NULL CHECK(cardinality(options)=4 AND array_lower(options,1)=1 AND array_position(options,NULL) IS NULL),
 correct smallint NOT NULL CHECK(correct BETWEEN 1 AND 4),
 explanation text NOT NULL CHECK(length(trim(explanation)) BETWEEN 1 AND 10000),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved','retired')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX questions_ready_idx ON tahsili.questions(school_id,subject) WHERE status='approved';
CREATE TABLE tahsili.attempts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 student_id uuid NOT NULL REFERENCES tahsili.accounts(id),
 school_id uuid NOT NULL REFERENCES tahsili.schools(id),
 kind text NOT NULL CHECK(kind IN ('diagnostic','practice','mock')),
 status text NOT NULL DEFAULT 'in_progress' CHECK(status IN ('in_progress','completed')),
 created_at timestamptz NOT NULL DEFAULT now(),
 completed_at timestamptz,
 CHECK((status='completed')=(completed_at IS NOT NULL))
);
CREATE UNIQUE INDEX one_diagnostic ON tahsili.attempts(student_id) WHERE kind='diagnostic';
CREATE UNIQUE INDEX one_open_attempt ON tahsili.attempts(student_id) WHERE status='in_progress';
CREATE INDEX attempts_school_idx ON tahsili.attempts(school_id,student_id,status);
CREATE TABLE tahsili.attempt_items (
 attempt_id uuid NOT NULL REFERENCES tahsili.attempts(id),
 position smallint NOT NULL CHECK(position BETWEEN 1 AND 60),
 question_id uuid NOT NULL REFERENCES tahsili.questions(id),
 subject text NOT NULL, skill text NOT NULL, prompt text NOT NULL,
 options text[] NOT NULL, correct smallint NOT NULL CHECK(correct BETWEEN 1 AND 4), explanation text NOT NULL,
 answer smallint CHECK(answer BETWEEN 1 AND 4),
 PRIMARY KEY(attempt_id,position), UNIQUE(attempt_id,question_id)
);
ALTER TABLE tahsili.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE tahsili.attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE tahsili.attempt_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tahsili.questions,tahsili.attempts,tahsili.attempt_items FROM PUBLIC,tahsili_runtime;

-- Actor ID must come only from server-verified provider identity. Never from the browser.
CREATE FUNCTION tahsili.learning_action(p_actor uuid,p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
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
      'classes',(SELECT count(*) FROM tahsili.classes c WHERE c.school_id=a.school_id AND (a.role IN ('admin','deputy') OR EXISTS(SELECT 1 FROM tahsili.class_memberships m WHERE m.class_id=c.id AND m.account_id=a.id AND m.school_id=a.school_id)))));
 END IF;
 IF a.role<>'student' THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 SELECT id INTO did FROM tahsili.attempts WHERE student_id=a.id AND school_id=a.school_id AND kind='diagnostic' AND status='completed';
 IF p_action='status' THEN
   SELECT count(*)=4 INTO ready FROM (SELECT subject FROM tahsili.questions WHERE school_id=a.school_id AND status='approved' GROUP BY subject HAVING count(*)>=15) q;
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
     IF s IS NULL OR s NOT IN ('math','physics','chemistry','biology') THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
     SELECT count(*)>=10 INTO ready FROM tahsili.questions WHERE school_id=a.school_id AND subject=s AND status='approved';
   ELSE
     SELECT count(*)=4 INTO ready FROM (SELECT subject FROM tahsili.questions WHERE school_id=a.school_id AND status='approved' GROUP BY subject HAVING count(*)>=15) q;
   END IF;
   IF NOT ready THEN RETURN jsonb_build_object('error','bank_not_ready'); END IF;
   INSERT INTO tahsili.attempts(student_id,school_id,kind) VALUES(a.id,a.school_id,k) RETURNING * INTO t;
   INSERT INTO tahsili.attempt_items(attempt_id,position,question_id,subject,skill,prompt,options,correct,explanation)
     SELECT t.id,row_number() OVER(ORDER BY CASE subject WHEN 'math' THEN 1 WHEN 'physics' THEN 2 WHEN 'chemistry' THEN 3 ELSE 4 END,rank)::smallint,id,subject,skill,prompt,options,correct,explanation
     FROM (SELECT q.*,row_number() OVER(PARTITION BY subject ORDER BY random()) rank FROM tahsili.questions q
       WHERE school_id=a.school_id AND status='approved' AND (k<>'practice' OR subject=s)) chosen
     WHERE rank<=CASE WHEN k='practice' THEN 10 ELSE 15 END;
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
       'subjects',(SELECT jsonb_agg(jsonb_build_object('subject',subject,'total',total,'correct',correct) ORDER BY subject) FROM (SELECT subject,count(*) total,count(*) FILTER(WHERE answer=correct) correct FROM tahsili.attempt_items WHERE attempt_id=t.id GROUP BY subject) q),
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

-- 004_staff.sql
-- Isolated review branch. No real accounts or question rows are inserted.

CREATE INDEX IF NOT EXISTS accounts_school_role_idx ON tahsili.accounts(school_id,role,status,id);
CREATE INDEX IF NOT EXISTS memberships_school_class_idx ON tahsili.class_memberships(school_id,class_id,role,account_id);
CREATE FUNCTION tahsili.staff_action(p_actor uuid,p_action text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE a tahsili.accounts%ROWTYPE; target tahsili.accounts%ROWTYPE; tid uuid; cid uuid; ccode text; yr text; g smallint; off int; q text;
BEGIN
 SELECT * INTO a FROM tahsili.accounts WHERE id=p_actor AND status='active' FOR UPDATE;
 IF NOT FOUND OR a.role NOT IN ('admin','deputy','teacher') THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_action='staff_directory' THEN
   IF coalesce(p_payload->>'offset','0') !~ '^[0-9]{1,5}$' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
   off:=coalesce((p_payload->>'offset')::int,0); q:=left(coalesce(p_payload->>'query',''),100);
   RETURN (WITH visible AS(
     SELECT u.id,u.display_name,u.status FROM tahsili.accounts u
     WHERE u.school_id=a.school_id AND u.role='student' AND (a.role IN ('admin','deputy') OR (u.status='active' AND EXISTS(
       SELECT 1 FROM tahsili.class_memberships m JOIN tahsili.class_memberships x ON x.class_id=m.class_id AND x.school_id=m.school_id
       WHERE m.account_id=a.id AND m.role='teacher' AND x.account_id=u.id AND x.role='student' AND m.school_id=a.school_id)))
       AND strpos(lower(u.display_name),lower(q))>0
   ), page AS(SELECT * FROM visible ORDER BY display_name,id LIMIT 50 OFFSET off)
   SELECT jsonb_build_object('total',(SELECT count(*) FROM visible),'offset',off,
     'students',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,'status',p.status,
       'classes',(SELECT coalesce(jsonb_agg(c.class_code ORDER BY c.class_code),'[]'::jsonb) FROM tahsili.class_memberships m JOIN tahsili.classes c ON c.id=m.class_id AND c.school_id=m.school_id WHERE m.account_id=p.id AND m.school_id=a.school_id AND (a.role IN ('admin','deputy') OR EXISTS(SELECT 1 FROM tahsili.class_memberships mt WHERE mt.class_id=c.id AND mt.account_id=a.id AND mt.role='teacher'))),
       'diagnosed',EXISTS(SELECT 1 FROM tahsili.attempts t WHERE t.student_id=p.id AND t.school_id=a.school_id AND t.kind='diagnostic' AND t.status='completed')) ORDER BY p.display_name,p.id),'[]'::jsonb) FROM page p),
     'classes',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'code',c.class_code,'grade',c.grade,'year',c.academic_year,
       'students',(SELECT count(*) FROM tahsili.class_memberships m JOIN tahsili.accounts u ON u.id=m.account_id WHERE m.class_id=c.id AND m.role='student' AND u.status='active')) ORDER BY c.academic_year,c.grade,c.class_code),'[]'::jsonb)
       FROM tahsili.classes c WHERE c.school_id=a.school_id AND (a.role IN ('admin','deputy') OR EXISTS(SELECT 1 FROM tahsili.class_memberships m WHERE m.class_id=c.id AND m.account_id=a.id AND m.role='teacher')))));
 ELSIF p_action='staff_create_class' THEN
   IF a.role NOT IN ('admin','deputy') THEN RETURN jsonb_build_object('error','forbidden'); END IF;
   ccode:=trim(p_payload->>'code'); yr:=trim(p_payload->>'year');
   IF ccode IS NULL OR length(ccode) NOT BETWEEN 1 AND 40 OR yr IS NULL OR yr !~ '^[0-9]{4}(-[0-9]{4})?$' OR coalesce(p_payload->>'grade','') !~ '^[1-3]$' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
   g:=(p_payload->>'grade')::smallint;
   INSERT INTO tahsili.classes(school_id,grade,class_code,academic_year) VALUES(a.school_id,g,ccode,yr) ON CONFLICT DO NOTHING RETURNING id INTO cid;
   IF cid IS NULL THEN RETURN jsonb_build_object('error','class_exists'); END IF;
   INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(a.id,'class_created','class',cid);
   RETURN jsonb_build_object('classId',cid);
 ELSIF p_action IN ('staff_student','staff_assign') THEN
   IF coalesce(p_payload->>'studentId','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
   tid:=(p_payload->>'studentId')::uuid;
   SELECT * INTO target FROM tahsili.accounts u WHERE u.id=tid AND u.school_id=a.school_id AND u.role='student' FOR UPDATE;
   IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
   IF a.role='teacher' AND (target.status<>'active' OR NOT EXISTS(SELECT 1 FROM tahsili.class_memberships m JOIN tahsili.class_memberships x ON x.class_id=m.class_id AND x.school_id=m.school_id WHERE m.school_id=a.school_id AND m.account_id=a.id AND m.role='teacher' AND x.account_id=tid AND x.role='student')) THEN RETURN jsonb_build_object('error','not_found'); END IF;
   IF p_action='staff_assign' THEN
     IF a.role NOT IN ('admin','deputy') THEN RETURN jsonb_build_object('error','forbidden'); END IF;
     IF target.status<>'active' OR coalesce(p_payload->>'classId','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
     cid:=(p_payload->>'classId')::uuid;
     IF NOT EXISTS(SELECT 1 FROM tahsili.classes WHERE id=cid AND school_id=a.school_id) THEN RETURN jsonb_build_object('error','not_found'); END IF;
     INSERT INTO tahsili.class_memberships(class_id,account_id,school_id,role) VALUES(cid,tid,a.school_id,'student') ON CONFLICT DO NOTHING;
     IF FOUND THEN INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(a.id,'student_assigned','account',tid); END IF;
     RETURN jsonb_build_object('assigned',true);
   END IF;
   RETURN (WITH scores AS(
       SELECT t.id,t.kind,t.completed_at,count(i.position) total,count(*) FILTER(WHERE i.answer=i.correct) correct
       FROM tahsili.attempts t JOIN tahsili.attempt_items i ON i.attempt_id=t.id
       WHERE t.student_id=tid AND t.school_id=a.school_id AND t.status='completed' GROUP BY t.id
     ), recent AS(SELECT * FROM scores ORDER BY completed_at DESC,id LIMIT 50),
     subs AS(SELECT i.subject,count(*) total,count(*) FILTER(WHERE i.answer=i.correct) correct FROM tahsili.attempts t JOIN tahsili.attempt_items i ON i.attempt_id=t.id WHERE t.student_id=tid AND t.school_id=a.school_id AND t.kind='diagnostic' AND t.status='completed' GROUP BY i.subject)
     SELECT jsonb_build_object('name',target.display_name,'status',target.status,'completedCount',(SELECT count(*) FROM scores),
       'history',(SELECT coalesce(jsonb_agg(to_jsonb(recent) ORDER BY completed_at DESC,id),'[]'::jsonb) FROM recent),
       'subjects',(SELECT coalesce(jsonb_agg(to_jsonb(subs) ORDER BY subject),'[]'::jsonb) FROM subs)));
 END IF;
 RETURN jsonb_build_object('error','invalid_request');
END;
$fn$;
REVOKE ALL ON FUNCTION tahsili.staff_action(uuid,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tahsili.staff_action(uuid,text,jsonb) TO tahsili_runtime;

-- 005_account_recovery.sql
-- Preview first. Restrict recovery requests to active, locally approved identities.

CREATE INDEX IF NOT EXISTS audit_recovery_idx ON tahsili.audit_log(target_id,occurred_at DESC) WHERE event_type='password_reset_requested';
CREATE FUNCTION tahsili.claim_password_reset(p_email text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE aid uuid;
BEGIN
 IF p_email IS NULL OR length(p_email) NOT BETWEEN 3 AND 254 THEN RETURN false; END IF;
 SELECT a.id INTO aid FROM tahsili.accounts a JOIN neon_auth."user" u ON u.id::text=a.auth_subject
 WHERE lower(u.email)=lower(p_email) AND a.status='active' FOR UPDATE OF a;
 IF aid IS NULL THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM tahsili.audit_log WHERE target_id=aid AND event_type='password_reset_requested' AND occurred_at>now()-interval '2 minutes') THEN RETURN false; END IF;
 IF (SELECT count(*) FROM tahsili.audit_log WHERE target_id=aid AND event_type='password_reset_requested' AND occurred_at>now()-interval '1 hour')>=5 THEN RETURN false; END IF;
 INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(NULL,'password_reset_requested','account',aid);
 RETURN true;
END;
$fn$;
REVOKE ALL ON FUNCTION tahsili.claim_password_reset(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tahsili.claim_password_reset(text) TO tahsili_runtime;

-- 006_account_management.sql
-- Preview only. No new user identities or records seeded.

CREATE UNIQUE INDEX IF NOT EXISTS one_active_deputy_per_school ON tahsili.accounts(school_id) WHERE role='deputy' AND status='active';
CREATE OR REPLACE FUNCTION tahsili.account_action(p_actor uuid,p_action text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE a tahsili.accounts%ROWTYPE; t tahsili.accounts%ROWTYPE; target uuid; subject text; nm text; wanted_email text; r text; st text;
BEGIN
 SELECT * INTO a FROM tahsili.accounts WHERE id=p_actor AND status='active' FOR UPDATE;
 IF NOT FOUND OR a.role NOT IN ('admin','deputy') THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_action='account_staff_list' THEN
   IF a.role<>'admin' THEN RETURN jsonb_build_object('error','forbidden'); END IF;
   RETURN jsonb_build_object('staff',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',u.id,'name',u.display_name,'role',u.role,'status',u.status,
       'classes',(SELECT coalesce(jsonb_agg(c.class_code ORDER BY c.class_code),'[]'::jsonb) FROM tahsili.class_memberships m JOIN tahsili.classes c ON c.id=m.class_id AND c.school_id=m.school_id WHERE m.account_id=u.id AND m.school_id=a.school_id)) ORDER BY u.role,u.display_name),'[]'::jsonb)
     FROM tahsili.accounts u WHERE u.school_id=a.school_id AND u.role IN ('admin','deputy','teacher')),
     'classes',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'code',c.class_code,'year',c.academic_year) ORDER BY c.academic_year,c.class_code),'[]'::jsonb) FROM tahsili.classes c WHERE c.school_id=a.school_id));
 ELSIF p_action='account_approve' THEN
   r:=p_payload->>'role'; nm:=trim(p_payload->>'name'); wanted_email:=lower(trim(p_payload->>'email'));
   IF r IS NULL OR r NOT IN ('student','teacher','deputy') OR nm IS NULL OR length(nm) NOT BETWEEN 1 AND 120 OR wanted_email IS NULL OR length(wanted_email) NOT BETWEEN 3 AND 254 THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
   IF a.role='deputy' AND r<>'student' THEN RETURN jsonb_build_object('error','forbidden'); END IF;
   SELECT u.id::text INTO subject FROM neon_auth."user" u WHERE lower(u.email)=wanted_email AND coalesce(u.banned,false)=false;
   IF subject IS NULL THEN RETURN jsonb_build_object('error','identity_missing'); END IF;
   IF EXISTS(SELECT 1 FROM tahsili.accounts WHERE auth_subject=subject) THEN RETURN jsonb_build_object('error','account_exists'); END IF;
   IF r='deputy' AND EXISTS(SELECT 1 FROM tahsili.accounts WHERE school_id=a.school_id AND role='deputy' AND status='active') THEN RETURN jsonb_build_object('error','deputy_exists'); END IF;
   INSERT INTO tahsili.accounts(school_id,auth_subject,display_name,role,status) VALUES(a.school_id,subject,nm,r,'active') ON CONFLICT DO NOTHING RETURNING id INTO target;
   IF target IS NULL THEN RETURN jsonb_build_object('error','account_exists'); END IF;
   INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(a.id,'account_approved','account',target);
   RETURN jsonb_build_object('approved',true);
 ELSIF p_action IN ('account_status','account_teacher_assign') THEN
   IF coalesce(p_payload->>'targetId','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
   target:=(p_payload->>'targetId')::uuid;
   SELECT * INTO t FROM tahsili.accounts WHERE id=target AND school_id=a.school_id FOR UPDATE;
   IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
   IF t.role='admin' OR t.id=a.id OR (a.role='deputy' AND t.role<>'student') THEN RETURN jsonb_build_object('error','forbidden'); END IF;
   IF p_action='account_status' THEN
     st:=p_payload->>'status';
     IF st IS NULL OR st NOT IN ('active','disabled') THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
     IF st='active' AND t.role='deputy' AND EXISTS(SELECT 1 FROM tahsili.accounts WHERE school_id=a.school_id AND role='deputy' AND status='active' AND id<>t.id) THEN RETURN jsonb_build_object('error','deputy_exists'); END IF;
     IF t.status<>st THEN
       UPDATE tahsili.accounts SET status=st WHERE id=t.id;
       INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(a.id,'account_'||st,'account',t.id);
     END IF;
     RETURN jsonb_build_object('updated',true);
   ELSE
     IF a.role<>'admin' OR t.role<>'teacher' OR t.status<>'active' THEN RETURN jsonb_build_object('error','forbidden'); END IF;
     IF coalesce(p_payload->>'classId','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
     IF NOT EXISTS(SELECT 1 FROM tahsili.classes WHERE id=(p_payload->>'classId')::uuid AND school_id=a.school_id) THEN RETURN jsonb_build_object('error','not_found'); END IF;
     INSERT INTO tahsili.class_memberships(class_id,account_id,school_id,role) VALUES((p_payload->>'classId')::uuid,t.id,a.school_id,'teacher') ON CONFLICT DO NOTHING;
     IF FOUND THEN INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(a.id,'teacher_assigned','account',t.id); END IF;
     RETURN jsonb_build_object('assigned',true);
   END IF;
 END IF;
 RETURN jsonb_build_object('error','invalid_request');
END;
$fn$;
REVOKE ALL ON FUNCTION tahsili.account_action(uuid,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tahsili.account_action(uuid,text,jsonb) TO tahsili_runtime;

-- 007_five_subjects.sql
-- Five subjects; retain 60 items for diagnostic and mock, 12 per subject. No data inserted.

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
