-- Run only on isolated review; all fixture rows rolled back, no credentials returned.
BEGIN;
DO $$
DECLARE school uuid; other_school uuid; admin uuid; teacher uuid; other_admin uuid; class uuid; sid uuid; result jsonb; code text; next_code text; token text:=repeat('a',64);
BEGIN
 INSERT INTO tahsili.schools(name) VALUES('QA temporary') RETURNING id INTO school;
 INSERT INTO tahsili.schools(name) VALUES('QA other temporary') RETURNING id INTO other_school;
 INSERT INTO tahsili.accounts(school_id,auth_subject,display_name,role,status) VALUES(school,'qa:'||gen_random_uuid(),'QA admin','admin','active') RETURNING id INTO admin;
 INSERT INTO tahsili.accounts(school_id,auth_subject,display_name,role,status) VALUES(school,'qa:'||gen_random_uuid(),'QA teacher','teacher','active') RETURNING id INTO teacher;
 INSERT INTO tahsili.accounts(school_id,auth_subject,display_name,role,status) VALUES(other_school,'qa:'||gen_random_uuid(),'QA other admin','admin','active') RETURNING id INTO other_admin;
 INSERT INTO tahsili.classes(school_id,grade,class_code,academic_year) VALUES(school,3,'QA','2026-2027') RETURNING id INTO class;
 IF tahsili.student_code_action(teacher,'student_create',jsonb_build_object('name','QA student','classId',class))->>'error'<>'forbidden' THEN RAISE EXCEPTION 'teacher restriction'; END IF;
 IF tahsili.student_code_action(other_admin,'student_create',jsonb_build_object('name','QA student','classId',class))->>'error'<>'not_found' THEN RAISE EXCEPTION 'school scope'; END IF;
 result:=tahsili.student_code_action(admin,'student_create',jsonb_build_object('name','QA student','classId',class)); sid:=(result->>'studentId')::uuid; code:=result->>'code';
 IF code IS NULL OR length(code)<>32 THEN RAISE EXCEPTION 'create code'; END IF;
 IF tahsili.student_session_action('login',repeat('B',32),token) IS NOT NULL THEN RAISE EXCEPTION 'invalid code'; END IF;
 IF tahsili.student_session_action('login',code,token)->>'id' IS DISTINCT FROM sid::text THEN RAISE EXCEPTION 'login'; END IF;
 IF tahsili.student_session_action('resolve',token,NULL)->>'role' IS DISTINCT FROM 'student' THEN RAISE EXCEPTION 'session'; END IF;
 IF tahsili.student_code_action(other_admin,'student_rotate',jsonb_build_object('studentId',sid))->>'error'<>'not_found' THEN RAISE EXCEPTION 'cross-school rotate'; END IF;
 next_code:=tahsili.student_code_action(admin,'student_rotate',jsonb_build_object('studentId',sid))->>'code';
 IF tahsili.student_session_action('resolve',token,NULL) IS NOT NULL OR tahsili.student_session_action('login',code,token) IS NOT NULL THEN RAISE EXCEPTION 'rotation failed'; END IF;
 IF tahsili.student_session_action('login',next_code,token)->>'id' IS DISTINCT FROM sid::text THEN RAISE EXCEPTION 'rotated login'; END IF;
 UPDATE tahsili.accounts SET status='disabled' WHERE id=sid;
 IF tahsili.student_session_action('resolve',token,NULL) IS NOT NULL OR tahsili.student_session_action('login',next_code,token) IS NOT NULL THEN RAISE EXCEPTION 'disabled'; END IF;
 UPDATE tahsili.accounts SET status='active' WHERE id=sid;
 IF tahsili.student_session_action('resolve',token,NULL) IS NOT NULL THEN RAISE EXCEPTION 'revived session'; END IF;
 IF tahsili.student_session_action('login',next_code,token)->>'id' IS DISTINCT FROM sid::text THEN RAISE EXCEPTION 'fresh login'; END IF;
 PERFORM tahsili.student_session_action('logout',token,NULL);
 IF tahsili.student_session_action('resolve',token,NULL) IS NOT NULL THEN RAISE EXCEPTION 'logout'; END IF;
 IF has_table_privilege('tahsili_runtime','tahsili.student_codes','SELECT') OR has_table_privilege('tahsili_runtime','tahsili.student_sessions','SELECT') THEN RAISE EXCEPTION 'table exposure'; END IF;
END $$;
ROLLBACK;
SELECT 'student code checks passed' AS result;
