-- Isolated review branch only. Synthetic fixtures are always rolled back.
BEGIN;
DO $test$
DECLARE sc uuid:=gen_random_uuid(); other_sc uuid:=gen_random_uuid(); st uuid:=gen_random_uuid(); other_st uuid:=gen_random_uuid();
 ad uuid:=gen_random_uuid(); dep uuid:=gen_random_uuid(); te uuid:=gen_random_uuid(); cl uuid:=gen_random_uuid();
 aid uuid; p jsonb; r jsonb; i int; start_time timestamptz:=clock_timestamp();
BEGIN
 INSERT INTO tahsili.schools(id,name) VALUES(sc,'QA temporary'),(other_sc,'QA temporary other');
 INSERT INTO tahsili.accounts(id,school_id,auth_subject,display_name,role,status)
 VALUES(st,sc,st::text,'QA student','student','active'),(other_st,other_sc,other_st::text,'QA other','student','active'),
 (ad,sc,ad::text,'QA admin','admin','active'),(dep,sc,dep::text,'QA deputy','deputy','active'),(te,sc,te::text,'QA teacher','teacher','active');
 INSERT INTO tahsili.accounts(school_id,auth_subject,display_name,role,status)
 SELECT sc,gen_random_uuid()::text,'QA synthetic','student','active' FROM generate_series(1,599);
 INSERT INTO tahsili.classes(id,school_id,grade,class_code,academic_year) VALUES(cl,sc,3,'QA','QA');
 INSERT INTO tahsili.class_memberships(class_id,account_id,school_id,role) VALUES(cl,st,sc,'student'),(cl,te,sc,'teacher');
 IF tahsili.learning_action(st,'start','{"kind":"diagnostic"}') ->> 'error' IS DISTINCT FROM 'bank_not_ready' THEN RAISE EXCEPTION 'empty bank not blocked'; END IF;
 IF tahsili.learning_action(st,'start','{"kind":"practice","subject":"math"}') ->> 'error' IS DISTINCT FROM 'diagnostic_required' THEN RAISE EXCEPTION 'diagnostic gate failed'; END IF;
 IF tahsili.learning_action(st,'staff_report','{}') ->> 'error' IS DISTINCT FROM 'forbidden' THEN RAISE EXCEPTION 'student report allowed'; END IF;
 IF tahsili.learning_action(ad,'staff_report','{}') ->> 'students' IS DISTINCT FROM '600' THEN RAISE EXCEPTION 'admin count wrong'; END IF;
 IF tahsili.learning_action(dep,'staff_report','{}') ->> 'students' IS DISTINCT FROM '600' THEN RAISE EXCEPTION 'deputy count wrong'; END IF;
 IF tahsili.learning_action(te,'staff_report','{}') ->> 'students' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'teacher class scope wrong'; END IF;
 INSERT INTO tahsili.questions(school_id,subject,skill,prompt,options,correct,explanation,status)
 SELECT sc,s,'QA skill','QA fixture '||g.fixture_no,ARRAY['A','B','C','D'],1,'QA fixture explanation','approved'
 FROM unnest(ARRAY['math','physics','chemistry','biology']) s CROSS JOIN generate_series(1,15) AS g(fixture_no);
 r:=tahsili.learning_action(st,'start','{"kind":"diagnostic"}'); aid:=(r->>'attemptId')::uuid;
 IF aid IS NULL THEN RAISE EXCEPTION 'start failed %',r; END IF;
 p:=jsonb_build_object('attemptId',aid);
 r:=tahsili.learning_action(st,'attempt',p);
 IF jsonb_array_length(r->'items') IS DISTINCT FROM 60 OR jsonb_path_exists(r,'$.items[*].correct') OR jsonb_path_exists(r,'$.items[*].explanation') THEN RAISE EXCEPTION 'attempt size or key leakage'; END IF;
 IF tahsili.learning_action(other_st,'attempt',p)->>'error' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'cross school attempt leakage'; END IF;
 IF tahsili.learning_action(st,'result',p)->>'error' IS DISTINCT FROM 'unfinished' THEN RAISE EXCEPTION 'premature result'; END IF;
 IF tahsili.learning_action(st,'finish',p)->>'error' IS DISTINCT FROM 'unfinished' THEN RAISE EXCEPTION 'premature finish'; END IF;
 IF tahsili.learning_action(st,'start','{"kind":"diagnostic"}')->>'attemptId' IS DISTINCT FROM aid::text THEN RAISE EXCEPTION 'resume mismatch'; END IF;
 FOR i IN 1..60 LOOP
  IF tahsili.learning_action(st,'answer',p||jsonb_build_object('position',i,'choice',CASE WHEN i<=15 THEN 2 ELSE 1 END))->>'saved' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'answer save failed'; END IF;
 END LOOP;
 IF tahsili.learning_action(st,'finish',p)->>'completed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'finish failed'; END IF;
 r:=tahsili.learning_action(st,'result',p);
 IF r->>'correct' IS DISTINCT FROM '45' OR r->>'total' IS DISTINCT FROM '60' OR r->>'recommendedSubject' IS DISTINCT FROM 'math' THEN RAISE EXCEPTION 'scoring or recommendation wrong'; END IF;
 IF tahsili.learning_action(st,'start','{"kind":"diagnostic"}')->>'error' IS DISTINCT FROM 'diagnostic_completed' THEN RAISE EXCEPTION 'repeated diagnostic'; END IF;
 IF tahsili.learning_action(st,'answer',p||'{"position":1,"choice":1}')->>'error' IS DISTINCT FROM 'attempt_closed' THEN RAISE EXCEPTION 'closed attempt mutable'; END IF;
 IF tahsili.learning_action(te,'staff_report','{}')->>'diagnosed' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'teacher report missing'; END IF;
 r:=tahsili.learning_action(st,'start','{"kind":"practice","subject":"math"}'); aid:=(r->>'attemptId')::uuid;
 IF jsonb_array_length(tahsili.learning_action(st,'attempt',jsonb_build_object('attemptId',aid))->'items') IS DISTINCT FROM 10 THEN RAISE EXCEPTION 'practice size'; END IF;
 UPDATE tahsili.accounts SET status='disabled' WHERE id=st;
 IF tahsili.learning_action(st,'status','{}')->>'error' IS DISTINCT FROM 'forbidden' THEN RAISE EXCEPTION 'disabled access'; END IF;
 RAISE NOTICE 'QA checks passed; 600 synthetic roster, diagnostic 60, practice 10; elapsed %',clock_timestamp()-start_time;
END $test$;
ROLLBACK;
SELECT (SELECT count(*) FROM tahsili.questions) AS bank_rows,
 (SELECT count(*) FROM tahsili.attempts) AS attempt_rows,
 (SELECT count(*) FROM tahsili.attempt_items) AS item_rows,
 (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='tahsili' AND c.relkind='r' AND c.relrowsecurity) AS rls_tables,
 has_function_privilege('tahsili_runtime','tahsili.learning_action(uuid,text,jsonb)','EXECUTE') AS runtime_can_execute,
 EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a WHERE p.oid='tahsili.learning_action(uuid,text,jsonb)'::regprocedure AND a.grantee=0 AND a.privilege_type='EXECUTE') AS public_can_execute;
