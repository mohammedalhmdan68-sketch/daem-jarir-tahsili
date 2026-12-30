-- Preview only. No new user identities or records seeded.
BEGIN;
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
COMMIT;
