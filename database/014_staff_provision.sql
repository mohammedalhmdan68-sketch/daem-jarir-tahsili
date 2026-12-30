-- Direct staff provisioning, scoped to authenticated school admin.
BEGIN;
ALTER TABLE tahsili.accounts ADD COLUMN staff_school_wide boolean NOT NULL DEFAULT false CHECK (NOT staff_school_wide OR role='teacher');
CREATE FUNCTION tahsili.staff_provision_action(p_actor uuid,p_action text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE a tahsili.accounts%ROWTYPE; sid text; verified boolean; banned boolean; em text; nm text; jt text; wide boolean; tid uuid; proof text;
BEGIN
 SELECT * INTO a FROM tahsili.accounts WHERE id=p_actor AND role='admin' AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_action NOT IN ('prepare','complete') OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
 em:=lower(btrim(p_payload->>'email')); nm:=btrim(p_payload->>'name'); jt:=nullif(btrim(p_payload->>'jobTitle'),''); proof:=p_payload->>'providerSubject';
 IF jsonb_typeof(p_payload->'email') IS DISTINCT FROM 'string' OR em IS NULL OR length(em) NOT BETWEEN 3 AND 254 OR em !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' OR jsonb_typeof(p_payload->'name') IS DISTINCT FROM 'string' OR nm IS NULL OR length(nm) NOT BETWEEN 1 AND 120 OR (p_payload ? 'jobTitle' AND jsonb_typeof(p_payload->'jobTitle') IS DISTINCT FROM 'string') OR coalesce(length(jt),0)>100 OR jsonb_typeof(p_payload->'schoolWide') IS DISTINCT FROM 'boolean' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
 wide:=(p_payload->>'schoolWide')::boolean;
 IF wide AND jt IS NULL THEN jt:='مدير المدرسة'; END IF;
 SELECT u.id::text,coalesce(u."emailVerified",false),coalesce(u.banned,false) INTO sid,verified,banned FROM neon_auth."user" u WHERE lower(u.email)=em;
 IF sid IS NOT NULL AND EXISTS(SELECT 1 FROM tahsili.accounts WHERE auth_subject=sid) THEN RETURN jsonb_build_object('error','account_exists'); END IF;
 IF banned THEN RETURN jsonb_build_object('error','identity_unavailable'); END IF;
 IF p_action='prepare' THEN
   IF sid IS NULL THEN RETURN jsonb_build_object('state','new'); END IF;
   IF verified THEN RETURN jsonb_build_object('state','verified'); END IF;
   RETURN jsonb_build_object('error','identity_unverified');
 END IF;
 IF sid IS NULL OR (NOT verified AND (proof IS NULL OR proof IS DISTINCT FROM sid)) OR (proof IS NOT NULL AND proof IS DISTINCT FROM sid) THEN RETURN jsonb_build_object('error','identity_unverified'); END IF;
 INSERT INTO tahsili.accounts(school_id,auth_subject,display_name,role,status,job_title,staff_school_wide) VALUES(a.school_id,sid,nm,'teacher','active',jt,wide) ON CONFLICT DO NOTHING RETURNING id INTO tid;
 IF tid IS NULL THEN RETURN jsonb_build_object('error','account_exists'); END IF;
 IF wide THEN
   INSERT INTO tahsili.class_memberships(class_id,account_id,school_id,role) SELECT c.id,tid,a.school_id,'teacher' FROM tahsili.classes c WHERE c.school_id=a.school_id ON CONFLICT DO NOTHING;
 END IF;
 INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(a.id,'account_approved','account',tid);
 RETURN jsonb_build_object('created',true);
END;
$fn$;
REVOKE ALL ON FUNCTION tahsili.staff_provision_action(uuid,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tahsili.staff_provision_action(uuid,text,jsonb) TO tahsili_runtime;
CREATE FUNCTION tahsili.assign_schoolwide_staff_on_class() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
BEGIN
 INSERT INTO tahsili.class_memberships(class_id,account_id,school_id,role) SELECT NEW.id,a.id,a.school_id,'teacher' FROM tahsili.accounts a WHERE a.school_id=NEW.school_id AND a.role='teacher' AND a.staff_school_wide ON CONFLICT DO NOTHING;
 RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION tahsili.assign_schoolwide_staff_on_class() FROM PUBLIC;
CREATE TRIGGER assign_schoolwide_staff AFTER INSERT ON tahsili.classes FOR EACH ROW EXECUTE FUNCTION tahsili.assign_schoolwide_staff_on_class();
CREATE FUNCTION tahsili.lookup_active_account_profile(p_subject text)
RETURNS TABLE(id uuid,school_id uuid,auth_subject text,role text,status text,job_title text,school_wide boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 SELECT a.id,a.school_id,a.auth_subject,a.role,a.status,a.job_title,a.staff_school_wide FROM tahsili.accounts a WHERE a.auth_subject=p_subject AND a.status='active' AND length(p_subject) BETWEEN 1 AND 512
$fn$;
REVOKE ALL ON FUNCTION tahsili.lookup_active_account_profile(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tahsili.lookup_active_account_profile(text) TO tahsili_runtime;
DO $patch$
DECLARE src text; before_def text;
BEGIN
 SELECT pg_get_functiondef('tahsili.account_action(uuid,text,jsonb)'::regprocedure) INTO src;
 before_def:=src; src:=replace(src,$a$'jobTitle',u.job_title,$a$,$b$'jobTitle',u.job_title,'schoolWide',u.staff_school_wide,$b$);
 IF src=before_def THEN RAISE EXCEPTION 'unexpected account list definition'; END IF;
 EXECUTE src;
END;
$patch$;
DO $verify$
BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='tahsili.accounts'::regclass) OR has_function_privilege('public','tahsili.staff_provision_action(uuid,text,jsonb)','EXECUTE') OR NOT has_function_privilege('tahsili_runtime','tahsili.staff_provision_action(uuid,text,jsonb)','EXECUTE') OR has_function_privilege('public','tahsili.lookup_active_account_profile(text)','EXECUTE') THEN RAISE EXCEPTION 'security mismatch'; END IF;
END;
$verify$;
COMMIT;
SELECT 'staff_provision_ready' AS status;
