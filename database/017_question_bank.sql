-- Tahsili question-bank foundation: no student, question or attempt rows seeded.
BEGIN;
ALTER TABLE tahsili.questions ADD COLUMN bank_meta jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(bank_meta)='object'), ADD COLUMN created_by uuid REFERENCES tahsili.accounts(id), ADD COLUMN reviewed_by uuid REFERENCES tahsili.accounts(id), ADD COLUMN reviewed_at timestamptz;
ALTER TABLE tahsili.attempt_items ADD COLUMN bank_meta jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(bank_meta)='object'), ADD COLUMN feedback_opened boolean NOT NULL DEFAULT false;
CREATE FUNCTION tahsili.valid_bank_meta(m jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT coalesce(jsonb_typeof(m)='object' AND m->>'grade' IN ('1','2','3') AND m->>'difficulty' IN ('easy','medium','hard') AND m->>'level' IN ('understand','apply','analyze','reason') AND NOT EXISTS(SELECT 1 FROM jsonb_each(m) j WHERE j.key NOT IN ('grade','unit','lesson','subskill','difficulty','level','source','hint','mental','creative','mistake','diagram') OR jsonb_typeof(j.value)<>'string' OR length(j.value#>>'{}')>CASE WHEN j.key='diagram' THEN 40000 WHEN j.key IN ('hint','mental','creative','mistake') THEN 4000 ELSE 300 END) AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['unit','lesson','subskill','source']) k WHERE length(btrim(coalesce(m->>k,'')))=0) AND (coalesce(m->>'diagram','')='' OR m->>'diagram' ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'),false)
$$;
REVOKE ALL ON FUNCTION tahsili.valid_bank_meta(jsonb) FROM PUBLIC,tahsili_runtime;
ALTER TABLE tahsili.questions ADD CONSTRAINT approved_question_complete CHECK(status<>'approved' OR (tahsili.valid_bank_meta(bank_meta) AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL));
CREATE INDEX question_bank_filters ON tahsili.questions(school_id,subject,(bank_meta->>'grade'),status);
CREATE FUNCTION tahsili.bank_action(actor uuid,action text,p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a tahsili.accounts%ROWTYPE; qid uuid; q tahsili.questions%ROWTYPE; m jsonb; subj text; st text; off integer; opts text[]; cor smallint; txt text; sk text; ex text;
BEGIN
 SELECT * INTO a FROM tahsili.accounts WHERE id=actor AND status='active' FOR UPDATE;
 IF NOT FOUND OR a.role NOT IN ('admin','deputy','teacher') THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
 IF action='bank_list' THEN
   IF coalesce(p->>'offset','0') !~ '^[0-9]{1,5}$' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
   off:=coalesce((p->>'offset')::int,0);
   RETURN (WITH v AS (SELECT id,subject,skill,prompt,options,correct,explanation,status,bank_meta,reviewed_at FROM tahsili.questions WHERE school_id=a.school_id AND (p->>'subject' IS NULL OR subject=p->>'subject') AND (p->>'grade' IS NULL OR bank_meta->>'grade'=p->>'grade') AND (p->>'state' IS NULL OR status=p->>'state') AND (p->>'query' IS NULL OR strpos(lower(prompt||' '||skill),lower(p->>'query'))>0)), pg AS (SELECT * FROM v ORDER BY subject,id LIMIT 20 OFFSET off) SELECT jsonb_build_object('total',(SELECT count(*) FROM v),'questions',(SELECT coalesce(jsonb_agg(to_jsonb(pg) ORDER BY subject,id),'[]'::jsonb) FROM pg)));
 ELSIF action='bank_coverage' THEN
   RETURN (SELECT jsonb_build_object('coverage',coalesce(jsonb_agg(to_jsonb(g) ORDER BY subject,grade,status),'[]'::jsonb)) FROM (SELECT subject,bank_meta->>'grade' grade,status,count(*) total FROM tahsili.questions WHERE school_id=a.school_id GROUP BY subject,bank_meta->>'grade',status) g);
 ELSIF action IN ('bank_create','bank_edit') THEN
   m:=p->'meta'; subj:=p->>'subject'; txt:=btrim(p->>'prompt'); sk:=btrim(p->>'skill'); ex:=btrim(p->>'explanation');
   IF NOT tahsili.valid_bank_meta(m) OR subj IS NULL OR subj NOT IN ('math','physics','chemistry','biology','ecology') OR coalesce(length(txt),0) NOT BETWEEN 1 AND 10000 OR coalesce(length(sk),0) NOT BETWEEN 1 AND 150 OR coalesce(length(ex),0) NOT BETWEEN 1 AND 10000 OR coalesce(p->>'correct','') !~ '^[1-4]$' OR jsonb_typeof(p->'options') IS DISTINCT FROM 'array' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
   IF jsonb_array_length(p->'options')<>4 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p->'options') j(v) WHERE jsonb_typeof(v)<>'string' OR coalesce(length(btrim(v#>>'{}')),0) NOT BETWEEN 1 AND 2000) THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
   SELECT array_agg(btrim(v) ORDER BY ord) INTO opts FROM jsonb_array_elements_text(p->'options') WITH ORDINALITY j(v,ord);
   IF (SELECT count(DISTINCT lower(v)) FROM unnest(opts) j(v))<>4 THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
   cor:=(p->>'correct')::smallint;
   IF action='bank_edit' THEN
      IF coalesce(p->>'questionId','') !~ '^[0-9a-fA-F-]{36}$' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
      qid:=(p->>'questionId')::uuid;
      SELECT * INTO q FROM tahsili.questions WHERE id=qid AND school_id=a.school_id FOR UPDATE;
      IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
   END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(a.school_id::text||':'||subj,0));
   IF EXISTS(SELECT 1 FROM tahsili.questions WHERE school_id=a.school_id AND subject=subj AND lower(regexp_replace(btrim(prompt),'[[:space:]]+',' ','g'))=lower(regexp_replace(txt,'[[:space:]]+',' ','g')) AND id IS DISTINCT FROM qid) THEN RETURN jsonb_build_object('error','duplicate_question'); END IF;
   IF action='bank_create' THEN
      INSERT INTO tahsili.questions(school_id,subject,skill,prompt,options,correct,explanation,bank_meta,created_by) VALUES(a.school_id,subj,sk,txt,opts,cor,ex,m,a.id) RETURNING id INTO qid;
   ELSE
      UPDATE tahsili.questions SET subject=subj,skill=sk,prompt=txt,options=opts,correct=cor,explanation=ex,bank_meta=m,status='draft',reviewed_by=NULL,reviewed_at=NULL WHERE id=qid;
   END IF;
   INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(a.id,action,'question',qid);
   RETURN jsonb_build_object('questionId',qid,'saved',true);
 ELSIF action='bank_review' THEN
   IF coalesce(p->>'questionId','') !~ '^[0-9a-fA-F-]{36}$' OR coalesce(p->>'state','') NOT IN ('approved','draft','retired') THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
   qid:=(p->>'questionId')::uuid; st:=p->>'state';
   SELECT * INTO q FROM tahsili.questions WHERE id=qid AND school_id=a.school_id FOR UPDATE;
   IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
   IF st='approved' AND (NOT tahsili.valid_bank_meta(q.bank_meta) OR q.status<>'draft') THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
   UPDATE tahsili.questions SET status=st,reviewed_by=CASE WHEN st='approved' THEN a.id ELSE NULL END,reviewed_at=CASE WHEN st='approved' THEN now() ELSE NULL END WHERE id=qid;
   INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(a.id,'question_'||st,'question',qid);
   RETURN jsonb_build_object('saved',true);
 END IF;
 RETURN jsonb_build_object('error','invalid_request');
END $$;
REVOKE ALL ON FUNCTION tahsili.bank_action(uuid,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tahsili.bank_action(uuid,text,jsonb) TO tahsili_runtime;
CREATE FUNCTION tahsili.snapshot_question_meta() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN SELECT bank_meta INTO STRICT NEW.bank_meta FROM tahsili.questions WHERE id=NEW.question_id; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION tahsili.snapshot_question_meta() FROM PUBLIC,tahsili_runtime;
CREATE TRIGGER question_meta_snapshot BEFORE INSERT ON tahsili.attempt_items FOR EACH ROW EXECUTE FUNCTION tahsili.snapshot_question_meta();
CREATE FUNCTION tahsili.guard_practice_feedback() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN IF OLD.feedback_opened AND OLD.answer IS DISTINCT FROM NEW.answer THEN RAISE EXCEPTION 'feedback already opened'; END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION tahsili.guard_practice_feedback() FROM PUBLIC,tahsili_runtime;
CREATE TRIGGER practice_feedback_lock BEFORE UPDATE OF answer ON tahsili.attempt_items FOR EACH ROW EXECUTE FUNCTION tahsili.guard_practice_feedback();
CREATE FUNCTION tahsili.practice_feedback(actor uuid,p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a tahsili.accounts%ROWTYPE; t tahsili.attempts%ROWTYPE; i tahsili.attempt_items%ROWTYPE;
BEGIN
 SELECT * INTO a FROM tahsili.accounts WHERE id=actor AND role='student' AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF coalesce(p->>'attemptId','') !~ '^[0-9a-fA-F-]{36}$' OR coalesce(p->>'position','') !~ '^([1-9]|[1-5][0-9]|60)$' THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
 SELECT * INTO t FROM tahsili.attempts WHERE id=(p->>'attemptId')::uuid AND student_id=a.id AND school_id=a.school_id AND kind='practice' AND status='in_progress' FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 SELECT * INTO i FROM tahsili.attempt_items WHERE attempt_id=t.id AND position=(p->>'position')::smallint FOR UPDATE;
 IF NOT FOUND OR i.answer IS NULL THEN RETURN jsonb_build_object('error','invalid_request'); END IF;
 UPDATE tahsili.attempt_items SET feedback_opened=true WHERE attempt_id=i.attempt_id AND position=i.position;
 RETURN jsonb_build_object('correct',i.correct,'answer',i.answer,'explanation',i.explanation,'meta',i.bank_meta- 'diagram');
END $$;
REVOKE ALL ON FUNCTION tahsili.practice_feedback(uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tahsili.practice_feedback(uuid,jsonb) TO tahsili_runtime;
DO $patch$
DECLARE s text; prior text;
BEGIN
 SELECT pg_get_functiondef('tahsili.learning_action(uuid,text,jsonb)'::regprocedure) INTO s;prior:=s;
 s:=replace(s,$old$'options',options,'answer',answer) ORDER BY position)$old$,$new$'options',options,'answer',answer,'diagram',bank_meta->>'diagram','hint',CASE WHEN t.kind='practice' THEN bank_meta->>'hint' ELSE NULL END,'feedbackOpened',feedback_opened) ORDER BY position)$new$);
 s:=replace(s,$old$'correct',correct,'explanation',explanation) ORDER BY position)$old$,$new$'correct',correct,'explanation',explanation,'meta',bank_meta,'diagram',bank_meta->>'diagram') ORDER BY position)$new$);
 IF s=prior OR strpos(s,'feedbackOpened')=0 OR strpos(s,$old$'meta',bank_meta$old$)=0 THEN RAISE EXCEPTION 'learning projection patch failed'; END IF;
 EXECUTE s;
END $patch$;
DO $$ BEGIN IF has_table_privilege('tahsili_runtime','tahsili.questions','SELECT') OR has_function_privilege('public','tahsili.bank_action(uuid,text,jsonb)','EXECUTE') OR NOT has_function_privilege('tahsili_runtime','tahsili.practice_feedback(uuid,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'bank privilege mismatch'; END IF; END $$;
COMMIT;
SELECT 'bank_foundation_ready' status;
