-- Already applied and tested against production. Preserves all existing permissions and school scope.
DO $patch$
DECLARE original text; old_filter text:=$old$(p->>'query' IS NULL OR strpos(lower(prompt||' '||skill),lower(p->>'query'))>0)$old$; new_filter text:=$new$(p->>'query' IS NULL OR CASE WHEN btrim(translate(p->>'query','٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789')) ~ '^(السؤال|سؤال)?[[:space:]]*[0-9]{1,9}$' THEN ltrim(substring(translate(bank_meta->>'source','٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789') from 'سؤال[[:space:]]+([0-9]{1,9})[[:space:]]*$'),'0')=ltrim(substring(btrim(translate(p->>'query','٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789')) from '([0-9]{1,9})$'),'0') ELSE strpos(lower(concat_ws(' ',prompt,skill,bank_meta->>'unit',bank_meta->>'lesson',bank_meta->>'subskill')),lower(btrim(p->>'query')))>0 END)$new$;
BEGIN
 SELECT pg_get_functiondef('tahsili.bank_action(uuid,text,jsonb)'::regprocedure) INTO original;
 IF strpos(original,new_filter)>0 THEN RETURN; END IF;
 IF (length(original)-length(replace(original,old_filter,'')))/length(old_filter)<>1 THEN RAISE EXCEPTION 'Expected exact search predicate once'; END IF;
 EXECUTE replace(original,old_filter,new_filter);
END $patch$;
