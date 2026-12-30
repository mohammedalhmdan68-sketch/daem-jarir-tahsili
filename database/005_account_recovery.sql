-- Preview first. Restrict recovery requests to active, locally approved identities.
BEGIN;
CREATE INDEX IF NOT EXISTS audit_recovery_idx ON tahsili.audit_log(target_id,occurred_at DESC) WHERE event_type='password_reset_requested';
CREATE FUNCTION tahsili.claim_password_reset(p_email text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE aid uuid;
BEGIN
 IF p_email IS NULL OR length(p_email) NOT BETWEEN 3 AND 254 THEN RETURN false; END IF;
 SELECT a.id INTO aid FROM tahsili.accounts a JOIN neon_auth."user" u ON u.id::text=a.auth_subject
 WHERE lower(u.email)=lower(p_email) AND a.status='active' FOR UPDATE OF a;
 IF aid IS NULL THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM tahsili.audit_log WHERE target_id=aid AND event_type='password_reset_requested' AND occurred_at>now()-interval '2 minutes') THEN RETURN false; END IF;
 IF (SELECT count(*) FROM tahsili.audit_log WHERE target_id=aid AND event_type='password_reset_requested' AND occurred_at>now()-interval '1 hour')>=5 THEN RETURN false; END IF;
 INSERT INTO tahsili.audit_log(actor_id,event_type,target_type,target_id) VALUES(NULL,'password_reset_requested','account',aid);
 RETURN true;
END;
$fn$;
REVOKE ALL ON FUNCTION tahsili.claim_password_reset(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tahsili.claim_password_reset(text) TO tahsili_runtime;
COMMIT;
