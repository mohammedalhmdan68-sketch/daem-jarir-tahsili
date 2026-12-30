-- Student authentication requires registered class, grade, full name and existing access code.
-- The existing signature and authorization grants are unchanged. Code-only login is rejected.
BEGIN;
CREATE OR REPLACE FUNCTION tahsili.student_session_action(p_action text,p_secret text,p_session text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a tahsili.accounts%ROWTYPE; digest bytea; v_identity jsonb; v_code text; v_name text; v_grade smallint; v_class text;
BEGIN
 IF p_action='login_identity' THEN
   IF coalesce(length(p_secret),0) NOT BETWEEN 1 AND 1024 OR coalesce(p_session,'') !~ '^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
   BEGIN v_identity:=p_secret::jsonb; EXCEPTION WHEN invalid_text_representation THEN RETURN NULL; END;
   IF jsonb_typeof(v_identity) IS DISTINCT FROM 'object' OR jsonb_typeof(v_identity->'name') IS DISTINCT FROM 'string' OR jsonb_typeof(v_identity->'code') IS DISTINCT FROM 'string' OR jsonb_typeof(v_identity->'grade') IS DISTINCT FROM 'number' OR coalesce(v_identity->>'grade','') <> '3' OR jsonb_typeof(v_identity->'classCode') IS DISTINCT FROM 'string' OR coalesce(v_identity->>'classCode','') !~ '^3/[1-6]$' THEN RETURN NULL; END IF;
   v_code:=v_identity->>'code'; v_name:=btrim(regexp_replace(v_identity->>'name','[[:space:]]+',' ','g')); v_grade:=(v_identity->>'grade')::smallint; v_class:=v_identity->>'classCode';
   IF coalesce(v_code,'') !~ '^[A-F0-9]{32}$' OR coalesce(length(v_name),0) NOT BETWEEN 5 AND 120 OR cardinality(string_to_array(v_name,' '))<3 THEN RETURN NULL; END IF;
   SELECT u.* INTO a FROM tahsili.student_codes c JOIN tahsili.accounts u ON u.id=c.student_id
    WHERE c.code_hash=sha256(convert_to(v_code,'UTF8')) AND u.role='student' AND u.status='active'
      AND lower(btrim(regexp_replace(u.display_name,'[[:space:]]+',' ','g')))=lower(v_name)
      AND EXISTS(SELECT 1 FROM tahsili.class_memberships m JOIN tahsili.classes cl ON cl.id=m.class_id AND cl.school_id=m.school_id WHERE m.account_id=u.id AND m.school_id=u.school_id AND m.role='student' AND cl.grade=v_grade AND cl.class_code=v_class) FOR UPDATE OF u;
   IF NOT FOUND THEN RETURN NULL; END IF;
   -- Recheck after taking the account lock, so concurrent rotation cannot issue an old-code session.
   IF NOT EXISTS(SELECT 1 FROM tahsili.student_codes WHERE student_id=a.id AND code_hash=sha256(convert_to(v_code,'UTF8'))) THEN RETURN NULL; END IF;
   DELETE FROM tahsili.student_sessions WHERE student_id=a.id OR expires_at<=now();
   INSERT INTO tahsili.student_sessions(session_hash,student_id,expires_at) VALUES(sha256(convert_to(p_session,'UTF8')),a.id,now()+interval '1 hour');
 ELSE
   IF p_action NOT IN ('resolve','logout') THEN RETURN NULL; END IF;
   IF coalesce(p_secret,'') !~ '^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
   digest:=sha256(convert_to(p_secret,'UTF8'));
   IF p_action='logout' THEN DELETE FROM tahsili.student_sessions WHERE session_hash=digest; RETURN jsonb_build_object('signedOut',true); END IF;
   IF p_action<>'resolve' THEN RETURN NULL; END IF;
   SELECT u.* INTO a FROM tahsili.student_sessions s JOIN tahsili.accounts u ON u.id=s.student_id
    WHERE s.session_hash=digest AND s.expires_at>now() AND u.role='student' AND u.status='active';
   IF NOT FOUND THEN RETURN NULL; END IF;
 END IF;
 RETURN jsonb_build_object('id',a.id,'school_id',a.school_id,'role','student');
END;
$$;
REVOKE ALL ON FUNCTION tahsili.student_session_action(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tahsili.student_session_action(text,text,text) TO tahsili_runtime;
-- Test with transaction-local synthetic account; raise a sentinel to roll back all test rows.
DO $check$
DECLARE school uuid; cid uuid; sid uuid; code text; token text; payload jsonb; r jsonb;
BEGIN
 SELECT c.school_id,c.id INTO school,cid FROM tahsili.classes c WHERE c.grade=3 AND c.class_code='3/1' ORDER BY c.id LIMIT 1;
 IF cid IS NULL THEN RAISE EXCEPTION 'grade 3 class required for verification'; END IF;
 BEGIN
   code:=upper(replace(gen_random_uuid()::text,'-','')); token:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
   INSERT INTO tahsili.accounts(school_id,auth_subject,display_name,role,status) VALUES(school,'code:'||gen_random_uuid()::text,'اختبار دخول مؤقت','student','active') RETURNING id INTO sid;
   INSERT INTO tahsili.class_memberships(class_id,account_id,school_id,role) VALUES(cid,sid,school,'student');
   INSERT INTO tahsili.student_codes(student_id,code_hash) VALUES(sid,sha256(convert_to(code,'UTF8')));
   payload:=jsonb_build_object('code',code,'name','اختبار دخول مؤقت','grade',3,'classCode','3/1');
   IF tahsili.student_session_action('login',code,token) IS NOT NULL THEN RAISE EXCEPTION 'legacy login accepted'; END IF;
   IF tahsili.student_session_action('login_identity',(payload-'classCode')::text,token) IS NOT NULL THEN RAISE EXCEPTION 'missing class accepted'; END IF;
   IF tahsili.student_session_action('login_identity',(payload||jsonb_build_object('classCode','3/2'))::text,token) IS NOT NULL THEN RAISE EXCEPTION 'wrong class accepted'; END IF;
   IF tahsili.student_session_action('login_identity',(payload||jsonb_build_object('grade',2))::text,token) IS NOT NULL THEN RAISE EXCEPTION 'wrong grade accepted'; END IF;
   IF tahsili.student_session_action('login_identity',(payload||jsonb_build_object('name','اسم مختلف تماماً'))::text,token) IS NOT NULL THEN RAISE EXCEPTION 'wrong name accepted'; END IF;
   IF tahsili.student_session_action('login_identity',(payload||jsonb_build_object('code',repeat('F',32)))::text,token) IS NOT NULL THEN RAISE EXCEPTION 'wrong code accepted'; END IF;
   r:=tahsili.student_session_action('login_identity',payload::text,token);
   IF r->>'id' IS DISTINCT FROM sid::text THEN RAISE EXCEPTION 'correct v_identity not accepted'; END IF;
   IF tahsili.student_session_action('resolve',token,NULL)->>'id' IS DISTINCT FROM sid::text THEN RAISE EXCEPTION 'session not resolved'; END IF;
   IF tahsili.student_session_action('logout',token,NULL)->>'signedOut' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'logout failed'; END IF;
   IF tahsili.student_session_action('resolve',token,NULL) IS NOT NULL THEN RAISE EXCEPTION 'session not revoked'; END IF;
   RAISE SQLSTATE 'Z0001' USING MESSAGE='rollback verification rows';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM tahsili.accounts WHERE id=sid) THEN RAISE EXCEPTION 'test account remained'; END IF;
 IF NOT has_function_privilege('tahsili_runtime','tahsili.student_session_action(text,text,text)','EXECUTE') OR has_function_privilege('public','tahsili.student_session_action(text,text,text)','EXECUTE') THEN RAISE EXCEPTION 'privilege mismatch'; END IF;
END;
$check$;
COMMIT;
SELECT 'class_login_verified' AS status;

