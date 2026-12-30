-- Tahsili only: school-wide operational access, no staff-account or security delegation.
BEGIN;
DO $$ BEGIN IF (SELECT count(*) FROM tahsili.schools)<>1 THEN RAISE EXCEPTION 'unexpected school count'; END IF; END $$;
DO $patch$
DECLARE s text; prior text; f text;
BEGIN
 FOREACH f IN ARRAY ARRAY['tahsili.staff_action(uuid,text,jsonb)','tahsili.learning_action(uuid,text,jsonb)','tahsili.student_code_action(uuid,text,jsonb)'] LOOP
  SELECT pg_get_functiondef(f::regprocedure) INTO s; prior:=s;
  s:=replace(s,$a$a.role IN ('admin','deputy')$a$,$b$a.role IN ('admin','deputy','teacher')$b$);
  s:=replace(s,$a$a.role NOT IN ('admin','deputy')$a$,$b$a.role NOT IN ('admin','deputy','teacher')$b$);
  s:=replace(s,$a$IF a.role='teacher' AND (target.status<>'active'$a$,$b$IF a.role='teacher' AND NOT a.staff_school_wide AND (target.status<>'active'$b$);
  IF s=prior THEN RAISE EXCEPTION 'unexpected staff function %',f; END IF;
  EXECUTE s;
 END LOOP;
 SELECT pg_get_functiondef('tahsili.account_action(uuid,text,jsonb)'::regprocedure) INTO s; prior:=s;
 s:=replace(s,$a$a.role NOT IN ('admin','deputy')$a$,$b$a.role NOT IN ('admin','deputy','teacher')$b$);
 s:=replace(s,$a$a.role='deputy' AND r<>'student'$a$,$b$a.role<>'admin' AND r<>'student'$b$);
 s:=replace(s,$a$a.role='deputy' AND t.role<>'student'$a$,$b$a.role<>'admin' AND t.role<>'student'$b$);
 IF s=prior OR strpos(s,$a$a.role<>'admin' AND t.role<>'student'$a$)=0 OR strpos(s,$a$a.role<>'admin' AND r<>'student'$a$)=0 THEN RAISE EXCEPTION 'unexpected account function'; END IF;
 EXECUTE s;
 SELECT pg_get_functiondef('tahsili.staff_provision_action(uuid,text,jsonb)'::regprocedure) INTO s; prior:=s;
 s:=replace(s,$a$wide:=(p_payload->>'schoolWide')::boolean;
 IF wide AND jt IS NULL THEN jt:='مدير المدرسة'; END IF;$a$,$b$wide:=true;$b$);
 IF s=prior THEN RAISE EXCEPTION 'unexpected provision function'; END IF;
 EXECUTE s;
END;
$patch$;
-- Ensure teacher access is independent of job title (new and pre-existing accounts).
CREATE FUNCTION tahsili.ensure_teacher_schoolwide() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN IF NEW.role='teacher' THEN NEW.staff_school_wide:=true; END IF; RETURN NEW; END;
$$;
REVOKE ALL ON FUNCTION tahsili.ensure_teacher_schoolwide() FROM PUBLIC;
CREATE TRIGGER teacher_schoolwide BEFORE INSERT OR UPDATE OF role,staff_school_wide ON tahsili.accounts FOR EACH ROW EXECUTE FUNCTION tahsili.ensure_teacher_schoolwide();
UPDATE tahsili.accounts SET staff_school_wide=true WHERE role='teacher' AND NOT staff_school_wide;
INSERT INTO tahsili.class_memberships(class_id,account_id,school_id,role)
 SELECT c.id,a.id,a.school_id,'teacher' FROM tahsili.accounts a JOIN tahsili.classes c ON c.school_id=a.school_id WHERE a.role='teacher' ON CONFLICT DO NOTHING;
-- School-local educational operation endpoints, no raw-table grants.
CREATE FUNCTION tahsili.staff_content_action(p_actor uuid,p_action text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a tahsili.accounts%ROWTYPE; sid uuid; qid uuid; nm text; subj text; sk text; pr text; ex text; opts text[]; cor smallint; off int; st text;
BEGIN
 SELECT * INTO a FROM tahsili.accounts WHERE id=p_actor AND status='active' FOR UPDATE;
 IF NOT FOUND OR a.role NOT IN ('admin','deputy','teacher') THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
 IF p_action='student_rename' THEN
  nm:=btrim(p_payload->>'name');
  IF nm IS NULL OR length(nm) NOT BETWEEN 1 AND 120 OR coalesce(p_payload->>'studentId','') !~ '^[0-9a-fA-F-]{36}$' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
  sid:=(p_payload->>'studentId')::uuid;
  UPDATE tahsili.accounts SET display_name=nm WHERE id=sid AND school_id=a.school_id AND role='student';
  IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
  INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(a.id,'student_renamed','account',sid);
  RETURN jsonb_build_object('updated',true);
 ELSIF p_action='bank_list' THEN
  subj:=p_payload->>'subject';
  IF subj IS NOT NULL AND subj NOT IN ('math','physics','chemistry','biology','ecology') OR coalesce(p_payload->>'offset','0') !~ '^[0-9]{1,5}$' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
  off:=coalesce((p_payload->>'offset')::int,0);
  RETURN (WITH visible AS (SELECT id,subject,skill,prompt,options,correct,explanation,status FROM tahsili.questions WHERE school_id=a.school_id AND (subj IS NULL OR subject=subj)), page AS (SELECT * FROM visible ORDER BY subject,id LIMIT 20 OFFSET off)
   SELECT jsonb_build_object('total',(SELECT count(*) FROM visible),'questions',(SELECT coalesce(jsonb_agg(to_jsonb(page) ORDER BY subject,id),'[]'::jsonb) FROM page)));
 ELSIF p_action='bank_create' THEN
  subj:=p_payload->>'subject'; sk:=btrim(p_payload->>'skill'); pr:=btrim(p_payload->>'prompt'); ex:=btrim(p_payload->>'explanation');
  IF subj IS NULL OR subj NOT IN ('math','physics','chemistry','biology','ecology') OR sk IS NULL OR length(sk) NOT BETWEEN 1 AND 150 OR pr IS NULL OR length(pr) NOT BETWEEN 1 AND 10000 OR ex IS NULL OR length(ex) NOT BETWEEN 1 AND 10000 OR coalesce(p_payload->>'correct','') !~ '^[1-4]$' OR jsonb_typeof(p_payload->'options') IS DISTINCT FROM 'array' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
  IF jsonb_array_length(p_payload->'options')<>4 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_payload->'options') j(v) WHERE jsonb_typeof(v)<>'string' OR length(btrim(v#>>'{}')) NOT BETWEEN 1 AND 2000) THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
  SELECT array_agg(btrim(v) ORDER BY ord) INTO opts FROM jsonb_array_elements_text(p_payload->'options') WITH ORDINALITY j(v,ord);
  IF (SELECT count(DISTINCT lower(v)) FROM unnest(opts) j(v))<>4 THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
  cor:=(p_payload->>'correct')::smallint;
  IF EXISTS(SELECT 1 FROM tahsili.questions WHERE school_id=a.school_id AND subject=subj AND lower(btrim(prompt))=lower(pr)) THEN RETURN jsonb_build_object('error','duplicate_question'); END IF;
  INSERT INTO tahsili.questions(school_id,subject,skill,prompt,options,correct,explanation,status) VALUES(a.school_id,subj,sk,pr,opts,cor,ex,'draft') RETURNING id INTO qid;
  INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(a.id,'question_draft_created','question',qid);
  RETURN jsonb_build_object('created',true);
 END IF;
 RETURN jsonb_build_object('error','invalid_request');
END;
$$;
REVOKE ALL ON FUNCTION tahsili.staff_content_action(uuid,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tahsili.staff_content_action(uuid,text,jsonb) TO tahsili_runtime;
DO $verify$ BEGIN
 IF has_function_privilege('public','tahsili.staff_content_action(uuid,text,jsonb)','EXECUTE') OR NOT has_function_privilege('tahsili_runtime','tahsili.staff_content_action(uuid,text,jsonb)','EXECUTE') OR has_table_privilege('tahsili_runtime','tahsili.questions','SELECT') OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='tahsili.questions'::regclass) THEN RAISE EXCEPTION 'bank privileges mismatch'; END IF;
END $verify$;
COMMIT;
SELECT 'staff_shared_operations_ready' AS status;
