-- Apply on the isolated review branch first. No real student data is seeded.
BEGIN;
CREATE TABLE tahsili.student_codes (
 student_id uuid PRIMARY KEY REFERENCES tahsili.accounts(id) ON DELETE CASCADE,
 code_hash bytea NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE tahsili.student_sessions (
 session_hash bytea PRIMARY KEY,
 student_id uuid NOT NULL REFERENCES tahsili.accounts(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
CREATE INDEX student_session_owner_idx ON tahsili.student_sessions(student_id);
ALTER TABLE tahsili.student_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE tahsili.student_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tahsili.student_codes,tahsili.student_sessions FROM PUBLIC,tahsili_runtime;
CREATE FUNCTION tahsili.student_code_action(p_actor uuid,p_action text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a tahsili.accounts%ROWTYPE; sid uuid; cid uuid; nm text; code text;
BEGIN
 SELECT * INTO a FROM tahsili.accounts WHERE id=p_actor AND status='active' FOR UPDATE;
 IF NOT FOUND OR a.role NOT IN ('admin','deputy') THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_action='student_create' THEN
   nm:=trim(p_payload->>'name'); cid:=(p_payload->>'classId')::uuid;
   IF nm IS NULL OR length(nm) NOT BETWEEN 1 AND 120 THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
   IF NOT EXISTS(SELECT 1 FROM tahsili.classes WHERE id=cid AND school_id=a.school_id) THEN RETURN jsonb_build_object('error','not_found'); END IF;
   INSERT INTO tahsili.accounts(school_id,auth_subject,display_name,role,status)
   VALUES(a.school_id,'code:'||gen_random_uuid()::text,nm,'student','active') RETURNING id INTO sid;
   INSERT INTO tahsili.class_memberships(class_id,account_id,school_id,role) VALUES(cid,sid,a.school_id,'student');
 ELSIF p_action='student_rotate' THEN
   sid:=(p_payload->>'studentId')::uuid;
   IF NOT EXISTS(SELECT 1 FROM tahsili.accounts WHERE id=sid AND school_id=a.school_id AND role='student' AND status='active' FOR UPDATE) THEN RETURN jsonb_build_object('error','not_found'); END IF;
 ELSE RETURN jsonb_build_object('error','invalid_request');
 END IF;
 code:=upper(replace(gen_random_uuid()::text,'-',''));
 INSERT INTO tahsili.student_codes(student_id,code_hash) VALUES(sid,sha256(convert_to(code,'UTF8')))
 ON CONFLICT(student_id) DO UPDATE SET code_hash=EXCLUDED.code_hash,created_at=now();
 DELETE FROM tahsili.student_sessions WHERE student_id=sid;
 INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(a.id,p_action,'account',sid);
 RETURN jsonb_build_object('studentId',sid,'code',code);
END;
$$;
CREATE FUNCTION tahsili.student_session_action(p_action text,p_secret text,p_session text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a tahsili.accounts%ROWTYPE; sid uuid; digest bytea;
BEGIN
 IF p_action='login' THEN
   IF coalesce(p_secret,'') !~ '^[A-F0-9]{32}$' OR coalesce(p_session,'') !~ '^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
   SELECT u.* INTO a FROM tahsili.student_codes c JOIN tahsili.accounts u ON u.id=c.student_id
    WHERE c.code_hash=sha256(convert_to(p_secret,'UTF8')) AND u.role='student' AND u.status='active' FOR UPDATE OF u;
   IF NOT FOUND THEN RETURN NULL; END IF;
   -- Recheck after taking the account lock, so concurrent rotation cannot issue an old-code session.
   IF NOT EXISTS(SELECT 1 FROM tahsili.student_codes WHERE student_id=a.id AND code_hash=sha256(convert_to(p_secret,'UTF8'))) THEN RETURN NULL; END IF;
   DELETE FROM tahsili.student_sessions WHERE student_id=a.id OR expires_at<=now();
   INSERT INTO tahsili.student_sessions(session_hash,student_id,expires_at) VALUES(sha256(convert_to(p_session,'UTF8')),a.id,now()+interval '1 hour');
 ELSE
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
REVOKE ALL ON FUNCTION tahsili.student_code_action(uuid,text,jsonb),tahsili.student_session_action(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tahsili.student_code_action(uuid,text,jsonb),tahsili.student_session_action(text,text,text) TO tahsili_runtime;
CREATE FUNCTION tahsili.revoke_disabled_student_sessions() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.role='student' AND NEW.status<>'active' THEN
   DELETE FROM tahsili.student_sessions WHERE student_id=NEW.id;
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION tahsili.revoke_disabled_student_sessions() FROM PUBLIC,tahsili_runtime;
CREATE TRIGGER revoke_disabled_student_sessions AFTER UPDATE OF status ON tahsili.accounts
 FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION tahsili.revoke_disabled_student_sessions();
COMMIT;
