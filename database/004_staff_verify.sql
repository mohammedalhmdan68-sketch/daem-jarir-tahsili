-- Run only on the isolated review branch. All synthetic fixtures rolled back.
BEGIN;
DO $test$
DECLARE sc uuid:=gen_random_uuid(); other_sc uuid:=gen_random_uuid(); ad uuid:=gen_random_uuid(); dp uuid:=gen_random_uuid(); te uuid:=gen_random_uuid(); st uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); suspended uuid:=gen_random_uuid(); c1 uuid; c2 uuid; other_class uuid; r jsonb; i int; j int; sid uuid;
BEGIN
 INSERT INTO tahsili.schools(id,name) VALUES(sc,'QA staff school'),(other_sc,'QA other school');
 INSERT INTO tahsili.accounts(id,school_id,auth_subject,display_name,role,status) VALUES
 (ad,sc,ad::text,'QA admin','admin','active'),(dp,sc,dp::text,'QA deputy','deputy','active'),
 (te,sc,te::text,'QA teacher','teacher','active'),(st,sc,st::text,'QA first','student','active'),
 (outsider,other_sc,outsider::text,'QA outsider','student','active'),(suspended,sc,suspended::text,'QA disabled','student','disabled');
 FOR i IN 1..20 LOOP
   r:=tahsili.staff_action(ad,'staff_create_class',jsonb_build_object('code','QA-'||i,'grade',3,'year','2026-2027'));
   IF r->>'classId' IS NULL THEN RAISE EXCEPTION 'class creation failed: %',r; END IF;
   c2:=(r->>'classId')::uuid;
   IF i=1 THEN c1:=c2; END IF;
   FOR j IN 1..30 LOOP
     IF i=1 AND j=1 THEN sid:=st; ELSE
       INSERT INTO tahsili.accounts(school_id,auth_subject,display_name,role,status) VALUES(sc,gen_random_uuid()::text,'QA pupil '||i||'-'||j,'student','active') RETURNING id INTO sid;
     END IF;
     IF tahsili.staff_action(dp,'staff_assign',jsonb_build_object('classId',c2,'studentId',sid))->>'assigned' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'assignment failed'; END IF;
   END LOOP;
 END LOOP;
 INSERT INTO tahsili.class_memberships(class_id,account_id,school_id,role) VALUES(c1,te,sc,'teacher');
 INSERT INTO tahsili.classes(school_id,grade,class_code,academic_year) VALUES(other_sc,3,'other','2026') RETURNING id INTO other_class;
 r:=tahsili.staff_action(ad,'staff_directory','{}');
 IF r->>'total' IS DISTINCT FROM '601' OR jsonb_array_length(r->'students')<>50 OR jsonb_array_length(r->'classes')<>20 THEN RAISE EXCEPTION 'directory counts failed'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(r->'classes') AS x WHERE x->>'students' IS DISTINCT FROM '30') THEN RAISE EXCEPTION 'distribution wrong'; END IF;
 r:=tahsili.staff_action(te,'staff_directory','{}');
 IF r->>'total' IS DISTINCT FROM '30' OR jsonb_array_length(r->'classes')<>1 THEN RAISE EXCEPTION 'teacher scope failed'; END IF;
 IF tahsili.staff_action(te,'staff_assign',jsonb_build_object('classId',c1,'studentId',st))->>'error' IS DISTINCT FROM 'forbidden' THEN RAISE EXCEPTION 'teacher assignment allowed'; END IF;
 IF tahsili.staff_action(ad,'staff_assign',jsonb_build_object('classId',other_class,'studentId',st))->>'error' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'cross school assignment allowed'; END IF;
 IF tahsili.staff_action(ad,'staff_student',jsonb_build_object('studentId',outsider))->>'error' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'cross school read allowed'; END IF;
 IF tahsili.staff_action(te,'staff_student',jsonb_build_object('studentId',st))->>'name' IS DISTINCT FROM 'QA first' THEN RAISE EXCEPTION 'teacher detail failed'; END IF;
 IF tahsili.staff_action(te,'staff_student',jsonb_build_object('studentId',sid))->>'error' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'out of class report allowed'; END IF;
 IF tahsili.staff_action(st,'staff_directory','{}')->>'error' IS DISTINCT FROM 'forbidden' THEN RAISE EXCEPTION 'student directory allowed'; END IF;
 IF tahsili.staff_action(ad,'staff_create_class','{"code":"QA-1","grade":3,"year":"2026-2027"}')->>'error' IS DISTINCT FROM 'class_exists' THEN RAISE EXCEPTION 'duplicate class allowed'; END IF;
 IF tahsili.staff_action(dp,'staff_assign',jsonb_build_object('classId',c1,'studentId',suspended))->>'error' IS DISTINCT FROM 'invalid_request' THEN RAISE EXCEPTION 'disabled assignment allowed'; END IF;
 INSERT INTO tahsili.questions(school_id,subject,skill,prompt,options,correct,explanation,status)
 SELECT sc,s,'QA synthetic','QA synthetic '||n,ARRAY['A','B','C','D'],1,'QA synthetic','approved'
 FROM unnest(ARRAY['math','physics','chemistry','biology']) AS s CROSS JOIN generate_series(1,15) AS n;
 FOR sid IN SELECT u.id FROM tahsili.accounts u WHERE u.school_id=sc AND u.role='student' AND u.status='active' LOOP
   r:=tahsili.learning_action(sid,'start','{"kind":"diagnostic"}');
   IF r->>'attemptId' IS NULL THEN RAISE EXCEPTION 'start failed'; END IF;
   IF tahsili.learning_action(sid,'answer',jsonb_build_object('attemptId',r->>'attemptId','position',1,'choice',1))->>'saved' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'save failed'; END IF;
 END LOOP;
 IF (SELECT count(*) FROM tahsili.attempts WHERE school_id=sc)<>600 OR (SELECT count(*) FROM tahsili.attempt_items i JOIN tahsili.attempts t ON t.id=i.attempt_id WHERE t.school_id=sc)<>36000 THEN RAISE EXCEPTION 'capacity row counts wrong'; END IF;
END;
$test$;
ROLLBACK;
SELECT (SELECT count(*) FROM tahsili.questions) bank_rows,(SELECT count(*) FROM tahsili.attempts) attempt_rows,(SELECT count(*) FROM tahsili.attempt_items) item_rows,
 has_function_privilege('tahsili_runtime','tahsili.staff_action(uuid,text,jsonb)','EXECUTE') runtime_can_execute,
 has_function_privilege('public','tahsili.staff_action(uuid,text,jsonb)','EXECUTE') public_can_execute;
