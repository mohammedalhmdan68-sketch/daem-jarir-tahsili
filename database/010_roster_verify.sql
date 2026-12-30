-- Synthetic capacity verification, strictly transactional. No access codes returned.
BEGIN;
DO $$
DECLARE school uuid; other_school uuid; manager uuid; other_manager uuid; teacher uuid; cid uuid; other_class uuid; batch jsonb; result jsonb; n int; k int;
BEGIN
 INSERT INTO tahsili.schools(name) VALUES('QA roster temporary') RETURNING id INTO school;
 INSERT INTO tahsili.schools(name) VALUES('QA roster other') RETURNING id INTO other_school;
 INSERT INTO tahsili.accounts(school_id,auth_subject,display_name,role,status) VALUES(school,'qa:'||gen_random_uuid(),'QA manager','admin','active') RETURNING id INTO manager;
 INSERT INTO tahsili.accounts(school_id,auth_subject,display_name,role,status) VALUES(other_school,'qa:'||gen_random_uuid(),'QA other','admin','active') RETURNING id INTO other_manager;
 INSERT INTO tahsili.accounts(school_id,auth_subject,display_name,role,status) VALUES(school,'qa:'||gen_random_uuid(),'QA teacher','teacher','active') RETURNING id INTO teacher;
 INSERT INTO tahsili.classes(school_id,grade,class_code,academic_year) VALUES(other_school,3,'QA','2026-2027') RETURNING id INTO other_class;
 FOR n IN 1..15 LOOP
   INSERT INTO tahsili.classes(school_id,grade,class_code,academic_year) VALUES(school,3,'QA-'||n,'2026-2027') RETURNING id INTO cid;
   SELECT jsonb_agg('QA student '||n||'-'||i) INTO batch FROM generate_series(1,40) i;
   IF tahsili.student_code_action(teacher,'student_batch_create',jsonb_build_object('classId',cid,'names',batch))->>'error' IS DISTINCT FROM 'forbidden' THEN RAISE EXCEPTION 'teacher creation permitted'; END IF;
   IF tahsili.student_code_action(other_manager,'student_batch_create',jsonb_build_object('classId',cid,'names',batch))->>'error' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'cross-school creation'; END IF;
   result:=tahsili.student_code_action(manager,'student_batch_create',jsonb_build_object('classId',cid,'names',batch));
   IF jsonb_array_length(result->'students') IS DISTINCT FROM 40 THEN RAISE EXCEPTION 'batch create'; END IF;
   IF tahsili.student_code_action(manager,'student_batch_create',jsonb_build_object('classId',cid,'names',batch))->>'error' IS DISTINCT FROM 'duplicate_student' THEN RAISE EXCEPTION 'duplicate batch accepted'; END IF;
   IF tahsili.student_code_action(manager,'student_batch_create',jsonb_build_object('classId',cid,'names',jsonb_build_array('duplicate','duplicate')))->>'error' IS DISTINCT FROM 'duplicate_student' THEN RAISE EXCEPTION 'in-batch duplicate accepted'; END IF;
   result:=tahsili.staff_action(manager,'staff_directory',jsonb_build_object('classId',cid));
   IF (result->>'total')::int IS DISTINCT FROM 40 THEN RAISE EXCEPTION 'class-filter count'; END IF;
   IF tahsili.staff_action(other_manager,'staff_directory',jsonb_build_object('classId',cid))->>'error' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'cross-school directory'; END IF;
   IF tahsili.staff_action(teacher,'staff_directory',jsonb_build_object('classId',cid))->>'error' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'unassigned teacher directory'; END IF;
 END LOOP;
 INSERT INTO tahsili.class_memberships(class_id,account_id,school_id,role) VALUES(cid,teacher,school,'teacher');
 IF (tahsili.staff_action(teacher,'staff_directory',jsonb_build_object('classId',cid))->>'total')::int IS DISTINCT FROM 40 THEN RAISE EXCEPTION 'assigned teacher directory'; END IF;
 IF (tahsili.staff_action(manager,'staff_directory','{}')->>'total')::int IS DISTINCT FROM 600 THEN RAISE EXCEPTION 'school count'; END IF;
 SELECT count(*) INTO k FROM tahsili.student_codes c JOIN tahsili.accounts a ON a.id=c.student_id WHERE a.school_id=school;
 IF k<>600 THEN RAISE EXCEPTION 'code count'; END IF;
END $$;
ROLLBACK;
SELECT '600 synthetic students, 15 classes, 600 codes; transactional checks passed' AS result;
