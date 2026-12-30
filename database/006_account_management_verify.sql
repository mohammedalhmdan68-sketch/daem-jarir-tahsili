-- Preview only; use synthetic actors. Roll back all fixtures.
BEGIN;
DO $test$
DECLARE sc uuid:=gen_random_uuid(); other_school uuid:=gen_random_uuid(); ad uuid:=gen_random_uuid(); dp uuid:=gen_random_uuid(); te uuid:=gen_random_uuid(); st uuid:=gen_random_uuid(); oth uuid:=gen_random_uuid(); cl uuid:=gen_random_uuid(); r jsonb;
BEGIN
 INSERT INTO tahsili.schools(id,name) VALUES(sc,'QA accounts'),(other_school,'QA other');
 INSERT INTO tahsili.accounts(id,school_id,auth_subject,display_name,role,status) VALUES
 (ad,sc,ad::text,'QA admin','admin','active'),(dp,sc,dp::text,'QA deputy','deputy','active'),(te,sc,te::text,'QA teacher','teacher','active'),(st,sc,st::text,'QA student','student','active'),(oth,other_school,oth::text,'QA other','student','active');
 INSERT INTO tahsili.classes(id,school_id,grade,class_code,academic_year) VALUES(cl,sc,3,'QA','2026');
 r:=tahsili.account_action(ad,'account_staff_list','{}');
 IF jsonb_array_length(r->'staff')<>3 THEN RAISE EXCEPTION 'staff list scope'; END IF;
 IF tahsili.account_action(dp,'account_staff_list','{}')->>'error' IS DISTINCT FROM 'forbidden' THEN RAISE EXCEPTION 'deputy staff list allowed'; END IF;
 IF tahsili.account_action(ad,'account_approve','{"role":"admin","name":"QA","email":"unknown@example.invalid"}')->>'error' IS DISTINCT FROM 'invalid_request' THEN RAISE EXCEPTION 'admin approval allowed'; END IF;
 IF tahsili.account_action(ad,'account_approve','{"role":"teacher","name":"QA","email":"unknown@example.invalid"}')->>'error' IS DISTINCT FROM 'identity_missing' THEN RAISE EXCEPTION 'unknown provider identity'; END IF;
 IF tahsili.account_action(dp,'account_approve','{"role":"teacher","name":"QA","email":"unknown@example.invalid"}')->>'error' IS DISTINCT FROM 'forbidden' THEN RAISE EXCEPTION 'deputy staff approval allowed'; END IF;
 IF tahsili.account_action(dp,'account_status',jsonb_build_object('targetId',ad,'status','disabled'))->>'error' IS DISTINCT FROM 'forbidden' THEN RAISE EXCEPTION 'admin disable allowed'; END IF;
 IF tahsili.account_action(ad,'account_status',jsonb_build_object('targetId',ad,'status','disabled'))->>'error' IS DISTINCT FROM 'forbidden' THEN RAISE EXCEPTION 'self disable allowed'; END IF;
 IF tahsili.account_action(ad,'account_status',jsonb_build_object('targetId',oth,'status','disabled'))->>'error' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'cross school mutation'; END IF;
 IF tahsili.account_action(dp,'account_status',jsonb_build_object('targetId',st,'status','disabled'))->>'updated' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'student disable failed'; END IF;
 IF EXISTS(SELECT 1 FROM tahsili.lookup_active_account(st::text)) THEN RAISE EXCEPTION 'disabled lookup allowed'; END IF;
 IF tahsili.account_action(dp,'account_status',jsonb_build_object('targetId',st,'status','active'))->>'updated' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'student activate failed'; END IF;
 IF tahsili.account_action(ad,'account_teacher_assign',jsonb_build_object('targetId',te,'classId',cl))->>'assigned' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'teacher assign failed'; END IF;
 IF tahsili.account_action(te,'account_staff_list','{}')->>'error' IS DISTINCT FROM 'forbidden' THEN RAISE EXCEPTION 'teacher account admin'; END IF;
END;
$test$;
ROLLBACK;
SELECT has_function_privilege('tahsili_runtime','tahsili.account_action(uuid,text,jsonb)','EXECUTE') runtime_execute,has_function_privilege('public','tahsili.account_action(uuid,text,jsonb)','EXECUTE') public_execute;
