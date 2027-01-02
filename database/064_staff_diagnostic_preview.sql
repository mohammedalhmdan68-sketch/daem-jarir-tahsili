-- Read-only staff model preview using the exact deployed diagnostic20 sampler.
BEGIN;
CREATE OR REPLACE FUNCTION tahsili.staff_diagnostic_preview(p_actor uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $preview$
DECLARE school uuid; result jsonb; seed text:=gen_random_uuid()::text;
BEGIN
 SELECT a.school_id INTO school FROM tahsili.accounts a
 WHERE a.id=p_actor AND a.status='active' AND a.role IN ('admin','deputy','teacher');
 IF NOT FOUND THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(v) ORDER BY v.position),'[]'::jsonb) INTO result
 FROM (
  SELECT row_number() OVER(ORDER BY CASE q.subject WHEN 'math' THEN 1 WHEN 'physics' THEN 2 WHEN 'chemistry' THEN 3 WHEN 'biology' THEN 4 ELSE 5 END,p.slot)::int AS position,
   q.id AS question_id,q.subject,q.prompt,q.options,q.correct,
   jsonb_build_object('grade',q.bank_meta->>'grade','unit',q.bank_meta->>'unit','lesson',q.bank_meta->>'lesson','subskill',q.bank_meta->>'subskill','difficulty',q.bank_meta->>'difficulty','level',q.bank_meta->>'level','diagram',q.bank_meta->>'diagram') AS bank_meta
  FROM tahsili.diagnostic20_pick(school,seed) p
  JOIN tahsili.questions q ON q.id=p.question_id AND q.school_id=school AND q.status='approved'
 ) v;
 IF jsonb_array_length(result)<>20 THEN RETURN jsonb_build_object('error','bank_not_ready');END IF;
 RETURN jsonb_build_object('items',result);
END;
$preview$;
REVOKE ALL ON FUNCTION tahsili.staff_diagnostic_preview(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tahsili.staff_diagnostic_preview(uuid) TO tahsili_runtime;
COMMIT;
