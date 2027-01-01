-- Course filtering is performed before pagination, preserving the existing school scope,
-- role checks, ordering, numeric search and 20-question response size. Backwards compatible.
BEGIN;
DO $patch$
DECLARE original text; old_filter text:=$old$(p->>'grade' IS NULL OR bank_meta->>'grade'=p->>'grade')$old$; new_filter text:=$new$(p->>'grade' IS NULL OR bank_meta->>'grade'=p->>'grade') AND (p->>'course' IS NULL OR CASE p->>'course'
 WHEN 'الأحياء 1' THEN subject='biology' AND bank_meta->>'grade'='1'
 WHEN 'الأحياء 2-1' THEN subject='biology' AND bank_meta->>'grade'='2' AND bank_meta->>'unit' IN ('شوكيات الجلد واللافقاريات الحبلية','الأسماك والبرمائيات','الزواحف والطيور','الثدييات','مقدمة في النباتات','تركيب النبات ووظائف أجزائه','التكاثر في النباتات الزهرية','تركيب الخلية ووظائفها','الطاقة الخلوية')
 WHEN 'الأحياء 2-2' THEN subject='biology' AND bank_meta->>'grade'='2' AND bank_meta->>'unit' IN ('الجهاز الهيكلي والجهاز العضلي','الجهاز العصبي','أجهزة الدوران والتنفس والإخراج','الجهاز الهضمي وجهاز الغدد الصم','التكاثر والنمو في الإنسان','جهاز المناعة','التكاثر الخلوي','التكاثر الجنسي والوراثة','الوراثة المعقدة والوراثة البشرية','الوراثة الجزيئية')
 WHEN 'علم البيئة' THEN subject='ecology' AND bank_meta->>'grade'='1'
 ELSE false END)$new$;
BEGIN
 SELECT pg_get_functiondef('tahsili.bank_action(uuid,text,jsonb)'::regprocedure) INTO original;
 IF strpos(original,new_filter)>0 THEN RETURN; END IF;
 IF (length(original)-length(replace(original,old_filter,'')))/length(old_filter)<>1 THEN RAISE EXCEPTION 'Expected exactly one bank grade filter'; END IF;
 IF strpos(original,'IF action=''bank_list'' THEN')=0 THEN RAISE EXCEPTION 'Unexpected bank definition'; END IF;
 EXECUTE replace(original,old_filter,new_filter);
END $patch$;
COMMIT;
