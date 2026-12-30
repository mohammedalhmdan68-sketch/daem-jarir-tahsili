-- Fixtures in isolated review branch only; all rolled back.
BEGIN;
DO $test$
DECLARE sc uuid:=gen_random_uuid(); st uuid:=gen_random_uuid(); ad uuid:=gen_random_uuid(); aid uuid; p jsonb; r jsonb; i int;
BEGIN
 INSERT INTO tahsili.schools(id,name) VALUES(sc,'QA five subjects');
 INSERT INTO tahsili.accounts(id,school_id,auth_subject,display_name,role,status) VALUES(st,sc,st::text,'QA student','student','active'),(ad,sc,ad::text,'QA admin','admin','active');
 INSERT INTO tahsili.questions(school_id,subject,skill,prompt,options,correct,explanation,status)
 SELECT sc,s,'QA synthetic','QA fixture '||g.n,ARRAY['A','B','C','D'],1,'QA synthetic','approved'
 FROM unnest(ARRAY['math','physics','chemistry','biology']) AS s CROSS JOIN generate_series(1,12) AS g(n);
 IF tahsili.learning_action(st,'status','{}')->>'diagnosticReady' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'four subject bank incorrectly ready'; END IF;
 IF tahsili.learning_action(st,'start','{"kind":"diagnostic"}')->>'error' IS DISTINCT FROM 'bank_not_ready' THEN RAISE EXCEPTION 'missing ecology not blocked'; END IF;
 INSERT INTO tahsili.questions(school_id,subject,skill,prompt,options,correct,explanation,status)
 SELECT sc,'ecology','QA synthetic','QA ecology '||g.n,ARRAY['A','B','C','D'],1,'QA synthetic','approved' FROM generate_series(1,12) AS g(n);
 IF tahsili.learning_action(st,'status','{}')->>'diagnosticReady' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'five subject bank not ready'; END IF;
 r:=tahsili.learning_action(st,'start','{"kind":"diagnostic"}'); aid:=(r->>'attemptId')::uuid; p:=jsonb_build_object('attemptId',aid);
 r:=tahsili.learning_action(st,'attempt',p);
 IF jsonb_array_length(r->'items')<>60 OR r->'items'->0->>'subject' IS DISTINCT FROM 'math' OR r->'items'->59->>'subject' IS DISTINCT FROM 'ecology' THEN RAISE EXCEPTION 'distribution or order'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(r->'items') x GROUP BY x->>'subject' HAVING count(*)<>12) OR jsonb_path_exists(r,'$.items[*].correct') THEN RAISE EXCEPTION 'item quotas or answer leak'; END IF;
 FOR i IN 1..60 LOOP
 IF tahsili.learning_action(st,'answer',p||jsonb_build_object('position',i,'choice',CASE WHEN i>48 THEN 2 ELSE 1 END))->>'saved' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'answer save'; END IF;
 END LOOP;
 IF tahsili.learning_action(st,'finish',p)->>'completed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'finish'; END IF;
 r:=tahsili.learning_action(st,'result',p);
 IF r->>'correct' IS DISTINCT FROM '48' OR jsonb_array_length(r->'subjects')<>5 OR r->>'recommendedSubject' IS DISTINCT FROM 'ecology' THEN RAISE EXCEPTION 'five subject result'; END IF;
 r:=tahsili.learning_action(ad,'staff_report','{}');
 IF jsonb_array_length(r->'subjectPerformance')<>5 OR jsonb_array_length(r->'bank')<>5 OR r->>'averagePercent' IS DISTINCT FROM '80.0' THEN RAISE EXCEPTION 'staff summary'; END IF;
 r:=tahsili.learning_action(st,'start','{"kind":"practice","subject":"ecology"}');
 IF jsonb_array_length(tahsili.learning_action(st,'attempt',jsonb_build_object('attemptId',r->>'attemptId'))->'items')<>10 THEN RAISE EXCEPTION 'ecology practice'; END IF;
END;
$test$;
ROLLBACK;
SELECT (SELECT count(*) FROM tahsili.questions) bank_rows,(SELECT count(*) FROM tahsili.attempts) attempt_rows,(SELECT count(*) FROM tahsili.attempt_items) item_rows,
has_function_privilege('tahsili_runtime','tahsili.learning_action(uuid,text,jsonb)','EXECUTE') runtime_access,has_function_privilege('public','tahsili.learning_action(uuid,text,jsonb)','EXECUTE') public_access;
