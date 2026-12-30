-- Independent four-digit student PINs. Never seed names or PINs in repository.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;
CREATE TABLE tahsili.student_pin_key (singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), secret bytea NOT NULL CHECK(length(secret)=32));
INSERT INTO tahsili.student_pin_key(secret) VALUES(public.gen_random_bytes(32));
ALTER TABLE tahsili.student_pin_key ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tahsili.student_pin_key FROM PUBLIC,tahsili_runtime;
ALTER TABLE tahsili.student_codes ADD COLUMN pin_cipher bytea, ADD COLUMN failed_count integer NOT NULL DEFAULT 0, ADD COLUMN locked_until timestamptz, ADD COLUMN failure_window timestamptz;
CREATE FUNCTION tahsili.issue_student_pin(sid uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE k bytea; b bytea; n integer; pin text; h bytea;
BEGIN
 SELECT secret INTO STRICT k FROM tahsili.student_pin_key WHERE singleton FOR UPDATE;
 IF (SELECT count(*) FROM tahsili.student_codes)>=10000 THEN RAISE EXCEPTION 'student PIN capacity'; END IF;
 LOOP
  b:=public.gen_random_bytes(2); n:=get_byte(b,0)*256+get_byte(b,1);
  CONTINUE WHEN n>=60000;
  pin:=lpad((n%10000)::text,4,'0');h:=public.hmac(convert_to(pin,'UTF8'),k,'sha256');
  EXIT WHEN NOT EXISTS(SELECT 1 FROM tahsili.student_codes WHERE code_hash=h);
 END LOOP;
 INSERT INTO tahsili.student_codes(student_id,code_hash,pin_cipher) VALUES(sid,h,public.pgp_sym_encrypt(pin,encode(k,'hex')))
 ON CONFLICT(student_id) DO UPDATE SET code_hash=EXCLUDED.code_hash,pin_cipher=EXCLUDED.pin_cipher,created_at=now(),failed_count=0,locked_until=NULL,failure_window=NULL;
 RETURN pin;
END $$;
REVOKE ALL ON FUNCTION tahsili.issue_student_pin(uuid) FROM PUBLIC,tahsili_runtime;
DO $patch$
DECLARE s text;
BEGIN
 SELECT pg_get_functiondef('tahsili.student_code_action(uuid,text,jsonb)'::regprocedure) INTO s;
 IF strpos(s,'code:=upper(replace(gen_random_uuid()')=0 THEN RAISE EXCEPTION 'unexpected code function'; END IF;
 s:=replace(s,$old$code:=upper(replace(gen_random_uuid()::text,'-',''));
     INSERT INTO tahsili.student_codes(student_id,code_hash) VALUES(sid,sha256(convert_to(code,'UTF8')));$old$,$new$code:=tahsili.issue_student_pin(sid);$new$);
 s:=replace(s,$old$code:=upper(replace(gen_random_uuid()::text,'-',''));
 INSERT INTO tahsili.student_codes(student_id,code_hash) VALUES(sid,sha256(convert_to(code,'UTF8')))
 ON CONFLICT(student_id) DO UPDATE SET code_hash=EXCLUDED.code_hash,created_at=now();$old$,$new$code:=tahsili.issue_student_pin(sid);$new$);
 IF strpos(s,'code:=upper(replace(gen_random_uuid()')>0 THEN RAISE EXCEPTION 'code patch incomplete'; END IF;
 s:=replace(s,$old$IF p_action='student_batch_create' THEN$old$,$new$IF p_action='student_code_view' THEN
   sid:=(p_payload->>'studentId')::uuid;
   SELECT public.pgp_sym_decrypt(c.pin_cipher,encode(k.secret,'hex')) INTO code FROM tahsili.student_codes c JOIN tahsili.accounts u ON u.id=c.student_id CROSS JOIN tahsili.student_pin_key k WHERE u.id=sid AND u.school_id=a.school_id AND u.role='student' AND u.status='active' AND c.pin_cipher IS NOT NULL;
   IF code IS NULL THEN RETURN jsonb_build_object('error','not_found'); END IF;
   INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(a.id,'student_code_view','account',sid);
   RETURN jsonb_build_object('studentId',sid,'code',code);
 ELSIF p_action='student_codes_view_class' THEN
   cid:=(p_payload->>'classId')::uuid;
   IF NOT EXISTS(SELECT 1 FROM tahsili.classes WHERE id=cid AND school_id=a.school_id) THEN RETURN jsonb_build_object('error','not_found'); END IF;
   INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(a.id,'student_codes_view_class','class',cid);
   RETURN (SELECT jsonb_build_object('students',coalesce(jsonb_agg(jsonb_build_object('studentId',u.id,'name',u.display_name,'code',public.pgp_sym_decrypt(c.pin_cipher,encode(k.secret,'hex'))) ORDER BY u.display_name,u.id),'[]'::jsonb)) FROM tahsili.class_memberships m JOIN tahsili.accounts u ON u.id=m.account_id AND u.school_id=m.school_id JOIN tahsili.student_codes c ON c.student_id=u.id CROSS JOIN tahsili.student_pin_key k WHERE m.class_id=cid AND m.school_id=a.school_id AND m.role='student' AND u.status='active' AND c.pin_cipher IS NOT NULL);
 ELSIF p_action='student_batch_create' THEN$new$);
 EXECUTE s;
END $patch$;
CREATE OR REPLACE FUNCTION tahsili.student_session_action(p_action text,p_secret text,p_session text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a tahsili.accounts%ROWTYPE; c tahsili.student_codes%ROWTYPE; k bytea; digest bytea; v_identity jsonb; v_code text; v_name text; v_class text; hits integer; fails integer;
BEGIN
 IF p_action='login_identity' THEN
   IF coalesce(length(p_secret),0) NOT BETWEEN 1 AND 1024 OR coalesce(p_session,'') !~ '^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
   BEGIN v_identity:=p_secret::jsonb; EXCEPTION WHEN invalid_text_representation THEN RETURN NULL; END;
   IF jsonb_typeof(v_identity) IS DISTINCT FROM 'object' OR jsonb_typeof(v_identity->'name') IS DISTINCT FROM 'string' OR jsonb_typeof(v_identity->'code') IS DISTINCT FROM 'string' OR jsonb_typeof(v_identity->'grade') IS DISTINCT FROM 'number' OR coalesce(v_identity->>'grade','')<>'3' OR coalesce(v_identity->>'classCode','') !~ '^3/[1-6]$' THEN RETURN NULL; END IF;
   v_code:=v_identity->>'code'; v_name:=btrim(regexp_replace(v_identity->>'name','[[:space:]]+',' ','g')); v_class:=v_identity->>'classCode';
   IF coalesce(v_code,'') !~ '^[0-9]{4}$' OR coalesce(length(v_name),0) NOT BETWEEN 5 AND 120 OR cardinality(string_to_array(v_name,' '))<3 THEN RETURN NULL; END IF;
   SELECT u.* INTO a FROM tahsili.accounts u WHERE u.role='student' AND u.status='active' AND lower(btrim(regexp_replace(u.display_name,'[[:space:]]+',' ','g')))=lower(v_name) AND EXISTS(SELECT 1 FROM tahsili.class_memberships m JOIN tahsili.classes cl ON cl.id=m.class_id AND cl.school_id=m.school_id WHERE m.account_id=u.id AND m.school_id=u.school_id AND m.role='student' AND cl.grade=3 AND cl.class_code=v_class) FOR UPDATE OF u;
   IF NOT FOUND THEN RETURN NULL; END IF;
   SELECT * INTO c FROM tahsili.student_codes WHERE student_id=a.id FOR UPDATE;
   IF NOT FOUND OR c.pin_cipher IS NULL OR c.locked_until>now() THEN RETURN NULL; END IF;
   SELECT secret INTO STRICT k FROM tahsili.student_pin_key WHERE singleton;
   IF c.code_hash<>public.hmac(convert_to(v_code,'UTF8'),k,'sha256') THEN
     fails:=CASE WHEN c.failure_window IS NULL OR c.failure_window<=now()-interval '15 minutes' THEN 1 ELSE c.failed_count+1 END;
     UPDATE tahsili.student_codes SET failed_count=fails,failure_window=CASE WHEN fails=1 THEN now() ELSE c.failure_window END,locked_until=CASE WHEN fails>=5 THEN now()+interval '15 minutes' ELSE NULL END WHERE student_id=a.id;
     RETURN NULL;
   END IF;
   UPDATE tahsili.student_codes SET failed_count=0,locked_until=NULL,failure_window=NULL WHERE student_id=a.id;
   DELETE FROM tahsili.student_sessions WHERE student_id=a.id OR expires_at<=now();
   INSERT INTO tahsili.student_sessions(session_hash,student_id,expires_at) VALUES(sha256(convert_to(p_session,'UTF8')),a.id,now()+interval '1 hour');
 ELSE
   IF p_action NOT IN ('resolve','logout') OR coalesce(p_secret,'') !~ '^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
   digest:=sha256(convert_to(p_secret,'UTF8'));
   IF p_action='logout' THEN DELETE FROM tahsili.student_sessions WHERE session_hash=digest; RETURN jsonb_build_object('signedOut',true); END IF;
   SELECT u.* INTO a FROM tahsili.student_sessions s JOIN tahsili.accounts u ON u.id=s.student_id WHERE s.session_hash=digest AND s.expires_at>now() AND u.role='student' AND u.status='active';
   IF NOT FOUND THEN RETURN NULL; END IF;
 END IF;
 RETURN jsonb_build_object('id',a.id,'school_id',a.school_id,'role','student');
END $$;
REVOKE ALL ON FUNCTION tahsili.student_session_action(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tahsili.student_session_action(text,text,text) TO tahsili_runtime;
DO $$ BEGIN
 IF has_table_privilege('tahsili_runtime','tahsili.student_pin_key','SELECT') OR has_table_privilege('tahsili_runtime','tahsili.student_codes','SELECT') OR has_function_privilege('tahsili_runtime','tahsili.issue_student_pin(uuid)','EXECUTE') OR NOT EXISTS(SELECT 1 FROM pg_indexes WHERE schemaname='tahsili' AND indexname='one_diagnostic') THEN RAISE EXCEPTION 'PIN privilege or diagnostic constraint missing'; END IF;
END $$;
COMMIT;
SELECT 'student_pin_ready' AS status;
