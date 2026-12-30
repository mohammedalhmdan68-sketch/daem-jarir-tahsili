-- Study notebook based solely on the student's completed attempts.
-- Diagnostic/mock: 6 grade-3 and 6 grade-1/2 questions in EACH of 5 subjects.
BEGIN;
CREATE FUNCTION tahsili.balanced_bank_ready(school uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT count(*)=5 FROM (
 SELECT subject FROM tahsili.questions WHERE school_id=school AND status='approved'
 GROUP BY subject HAVING count(*) FILTER(WHERE bank_meta->>'grade'='3')>=6
 AND count(*) FILTER(WHERE bank_meta->>'grade' IN ('1','2'))>=6
 ) q;
$$;
REVOKE ALL ON FUNCTION tahsili.balanced_bank_ready(uuid) FROM PUBLIC,tahsili_runtime;

CREATE FUNCTION tahsili.study_notebook(actor uuid,action text,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a tahsili.accounts%ROWTYPE; off integer;
BEGIN
 SELECT * INTO a FROM tahsili.accounts WHERE id=actor AND role='student' AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF action NOT IN ('study_summary','study_mistakes','study_rules') OR coalesce(p->>'offset','0') !~ '^[0-9]{1,5}$' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
 IF EXISTS(SELECT 1 FROM tahsili.attempts WHERE student_id=a.id AND school_id=a.school_id AND status='in_progress') THEN RETURN jsonb_build_object('error','review_locked'); END IF;
 IF NOT EXISTS(SELECT 1 FROM tahsili.attempts WHERE student_id=a.id AND school_id=a.school_id AND status='completed' AND kind='diagnostic') THEN RETURN jsonb_build_object('error','diagnostic_required'); END IF;
 off:=coalesce((p->>'offset')::int,0);
 IF action='study_summary' THEN
 RETURN (WITH latest AS (
 SELECT DISTINCT ON(i.question_id) i.question_id,i.subject,i.skill,i.answer,i.correct,i.bank_meta
 FROM tahsili.attempts t JOIN tahsili.attempt_items i ON i.attempt_id=t.id
 WHERE t.student_id=a.id AND t.school_id=a.school_id AND t.status='completed'
 ORDER BY i.question_id,t.completed_at DESC,t.id DESC
 ), subjects AS (SELECT subject,count(*) total,count(*) FILTER(WHERE answer=correct) correct FROM latest GROUP BY subject),
 skills AS (SELECT subject,skill,coalesce(nullif(bank_meta->>'subskill',''),skill) subskill,count(*) total,count(*) FILTER(WHERE answer=correct) correct FROM latest GROUP BY 1,2,3)
 SELECT jsonb_build_object('mistakes',(SELECT count(*) FROM latest WHERE answer IS DISTINCT FROM correct),
 'rules',(SELECT count(DISTINCT i.bank_meta->>'mental') FROM tahsili.attempts t JOIN tahsili.attempt_items i ON i.attempt_id=t.id WHERE t.student_id=a.id AND t.school_id=a.school_id AND t.status='completed' AND coalesce(i.bank_meta->>'mental','')<>''),
 'subjects',(SELECT coalesce(jsonb_agg(to_jsonb(subjects) ORDER BY subject),'[]'::jsonb) FROM subjects),
 'skills',(SELECT coalesce(jsonb_agg(to_jsonb(skills) ORDER BY correct::numeric/total,subject,skill,subskill),'[]'::jsonb) FROM skills),
 'recommendedSubject',(SELECT subject FROM subjects ORDER BY correct::numeric/total,subject LIMIT 1),
 'recommendedSkill',(SELECT subskill FROM skills WHERE subject=(SELECT subject FROM subjects ORDER BY correct::numeric/total,subject LIMIT 1) ORDER BY correct::numeric/total,skill,subskill LIMIT 1)));
 ELSIF action='study_mistakes' THEN
 RETURN (WITH latest AS (
 SELECT DISTINCT ON(i.question_id) i.question_id,i.subject,i.skill,i.prompt,i.options,i.answer,i.correct,i.explanation,i.bank_meta AS meta,t.completed_at
 FROM tahsili.attempts t JOIN tahsili.attempt_items i ON i.attempt_id=t.id
 WHERE t.student_id=a.id AND t.school_id=a.school_id AND t.status='completed'
 ORDER BY i.question_id,t.completed_at DESC,t.id DESC
 ), wrong AS (SELECT * FROM latest WHERE answer IS DISTINCT FROM correct),
 pg AS (SELECT * FROM wrong ORDER BY completed_at DESC,question_id LIMIT 10 OFFSET off)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM wrong),'items',(SELECT coalesce(jsonb_agg(to_jsonb(pg) ORDER BY completed_at DESC,question_id),'[]'::jsonb) FROM pg)));
 ELSE
 RETURN (WITH history AS (
 SELECT DISTINCT ON(i.bank_meta->>'mental') i.subject,i.skill,i.bank_meta->>'mental' AS mental,i.bank_meta->>'subskill' AS subskill
 FROM tahsili.attempts t JOIN tahsili.attempt_items i ON i.attempt_id=t.id
 WHERE t.student_id=a.id AND t.school_id=a.school_id AND t.status='completed' AND coalesce(i.bank_meta->>'mental','')<>''
 ORDER BY i.bank_meta->>'mental',t.completed_at DESC,t.id DESC
 ), pg AS (SELECT * FROM history ORDER BY subject,skill,mental LIMIT 15 OFFSET off)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM history),'items',(SELECT coalesce(jsonb_agg(to_jsonb(pg) ORDER BY subject,skill,mental),'[]'::jsonb) FROM pg)));
 END IF;
END $$;
REVOKE ALL ON FUNCTION tahsili.study_notebook(uuid,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tahsili.study_notebook(uuid,text,jsonb) TO tahsili_runtime;
DO $patch$
DECLARE s text; old text; ranking text; selection text;
BEGIN
 SELECT pg_get_functiondef('tahsili.learning_action(uuid,text,jsonb)'::regprocedure) INTO s;
 old:=$old$SELECT count(*)=5 INTO ready FROM (SELECT subject FROM tahsili.questions WHERE school_id=a.school_id AND status='approved' GROUP BY subject HAVING count(*)>=12) q;$old$;
 IF (length(s)-length(replace(s,old,'')))/length(old)<>2 THEN RAISE EXCEPTION 'readiness patch mismatch'; END IF;
 s:=replace(s,old,'SELECT tahsili.balanced_bank_ready(a.school_id) INTO ready;');
 ranking:=$old$row_number() OVER(PARTITION BY subject ORDER BY random()) rank$old$;
 IF strpos(s,ranking)=0 THEN RAISE EXCEPTION 'ranking patch mismatch'; END IF;
 s:=replace(s,ranking,$new$row_number() OVER(PARTITION BY subject, CASE WHEN k='practice' THEN 'practice' WHEN q.bank_meta->>'grade'='3' THEN 'upper' ELSE 'lower' END ORDER BY CASE WHEN k='practice' AND EXISTS(SELECT 1 FROM tahsili.attempt_items pi JOIN tahsili.attempts pa ON pa.id=pi.attempt_id WHERE pa.student_id=a.id AND pa.school_id=a.school_id AND pa.status='completed' AND pi.question_id=q.id AND pi.answer IS DISTINCT FROM pi.correct AND NOT EXISTS(SELECT 1 FROM tahsili.attempt_items ci JOIN tahsili.attempts ca ON ca.id=ci.attempt_id WHERE ca.student_id=a.id AND ca.school_id=a.school_id AND ca.status='completed' AND ci.question_id=q.id AND ci.answer=ci.correct AND ca.completed_at>pa.completed_at)) THEN 0 ELSE 1 END, random()) rank$new$);
 selection:=$old$WHERE rank<=CASE WHEN k='practice' THEN 10 ELSE 12 END;$old$;
 IF strpos(s,selection)=0 THEN RAISE EXCEPTION 'selection patch mismatch'; END IF;
 s:=replace(s,selection,$new$WHERE rank<=CASE WHEN k='practice' THEN 10 ELSE 6 END;$new$);
 old:=$old$'position',position,'prompt',prompt,'options',options,'answer',answer,'correct',correct,'explanation',explanation,'meta',bank_meta$old$;
 IF strpos(s,old)=0 THEN RAISE EXCEPTION 'result patch mismatch'; END IF;
 s:=replace(s,old,$new$'position',position,'subject',subject,'prompt',prompt,'options',options,'answer',answer,'correct',correct,'explanation',explanation,'meta',bank_meta$new$);
 old:=$old$'bank',(SELECT coalesce(jsonb_agg$old$;
 IF strpos(s,old)=0 THEN RAISE EXCEPTION 'staff coverage patch mismatch'; END IF;
 s:=replace(s,old,$new$'balancedReady',tahsili.balanced_bank_ready(a.school_id),'gradeCoverage',(SELECT coalesce(jsonb_agg(to_jsonb(gr)),'[]'::jsonb) FROM (SELECT subject,bank_meta->>'grade' grade,count(*) total FROM tahsili.questions WHERE school_id=a.school_id AND status='approved' GROUP BY 1,2) gr),'bank',(SELECT coalesce(jsonb_agg$new$);
 EXECUTE s;
END $patch$;
COMMIT;
