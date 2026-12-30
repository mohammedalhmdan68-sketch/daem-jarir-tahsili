-- Optional teacher label, separate from authorization role. Production applied 2026-12-30.
BEGIN;
ALTER TABLE tahsili.accounts ADD COLUMN job_title text CHECK (job_title IS NULL OR (role='teacher' AND length(job_title) BETWEEN 1 AND 100 AND job_title=btrim(job_title)));
DO $patch$
DECLARE src text; oldsrc text; parts text[][] := ARRAY[
 ARRAY[$a$'role',u.role,'status',u.status,$a$,$b$'role',u.role,'status',u.status,'jobTitle',u.job_title,$b$],
 ARRAY[$a$   IF a.role='deputy' AND r<>'student' THEN$a$,$b$   IF p_payload ? 'jobTitle' AND (r<>'teacher' OR jsonb_typeof(p_payload->'jobTitle') IS DISTINCT FROM 'string' OR length(btrim(p_payload->>'jobTitle'))>100) THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
   IF a.role='deputy' AND r<>'student' THEN$b$],
 ARRAY[$a$INSERT INTO tahsili.accounts(school_id,auth_subject,display_name,role,status) VALUES(a.school_id,subject,nm,r,'active')$a$,$b$INSERT INTO tahsili.accounts(school_id,auth_subject,display_name,role,status,job_title) VALUES(a.school_id,subject,nm,r,'active',CASE WHEN r='teacher' THEN nullif(btrim(p_payload->>'jobTitle'),'') ELSE NULL END)$b$]
]; pair text[];
BEGIN
 SELECT pg_get_functiondef('tahsili.account_action(uuid,text,jsonb)'::regprocedure) INTO src;
 FOREACH pair SLICE 1 IN ARRAY parts LOOP
   oldsrc:=src; src:=replace(src,pair[1],pair[2]);
   IF src=oldsrc THEN RAISE EXCEPTION 'unexpected account_action definition'; END IF;
 END LOOP;
 EXECUTE src;
END;
$patch$;
DO $verify$
BEGIN
 IF NOT has_function_privilege('tahsili_runtime','tahsili.account_action(uuid,text,jsonb)','EXECUTE') OR has_function_privilege('public','tahsili.account_action(uuid,text,jsonb)','EXECUTE') OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='tahsili.accounts'::regclass) THEN RAISE EXCEPTION 'security mismatch'; END IF;
END;
$verify$;
COMMIT;
SELECT 'teacher_job_title_ready' AS status;
