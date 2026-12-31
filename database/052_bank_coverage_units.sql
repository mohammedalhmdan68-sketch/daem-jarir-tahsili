BEGIN;
DO $patch$
DECLARE orig text;
BEGIN
 SELECT pg_get_functiondef('tahsili.bank_action(uuid,text,jsonb)'::regprocedure) INTO orig;
 IF strpos(orig,$new$SELECT subject,bank_meta->>'grade' grade,CASE WHEN subject='biology' THEN bank_meta->>'unit' ELSE NULL END AS unit,status,count(*) total FROM tahsili.questions WHERE school_id=a.school_id GROUP BY subject,bank_meta->>'grade',CASE WHEN subject='biology' THEN bank_meta->>'unit' ELSE NULL END,status$new$)>0 THEN RETURN; END IF;
 IF (length(orig)-length(replace(orig,$old$SELECT subject,bank_meta->>'grade' grade,status,count(*) total FROM tahsili.questions WHERE school_id=a.school_id GROUP BY subject,bank_meta->>'grade',status$old$,'')))/length($old$SELECT subject,bank_meta->>'grade' grade,status,count(*) total FROM tahsili.questions WHERE school_id=a.school_id GROUP BY subject,bank_meta->>'grade',status$old$)<>1 THEN RAISE EXCEPTION 'Unexpected coverage definition'; END IF;
 EXECUTE replace(orig,$old$SELECT subject,bank_meta->>'grade' grade,status,count(*) total FROM tahsili.questions WHERE school_id=a.school_id GROUP BY subject,bank_meta->>'grade',status$old$,$new$SELECT subject,bank_meta->>'grade' grade,CASE WHEN subject='biology' THEN bank_meta->>'unit' ELSE NULL END AS unit,status,count(*) total FROM tahsili.questions WHERE school_id=a.school_id GROUP BY subject,bank_meta->>'grade',CASE WHEN subject='biology' THEN bank_meta->>'unit' ELSE NULL END,status$new$);
END $patch$;
COMMIT;
