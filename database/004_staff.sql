-- Isolated review branch. No real accounts or question rows are inserted.
BEGIN;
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
COMMIT;
