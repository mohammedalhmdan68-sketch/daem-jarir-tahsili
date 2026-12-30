-- Review only: run as the schema owner after taking an isolated test branch.
-- No passwords, student data, or question data in this migration.
BEGIN;
CREATE ROLE tahsili_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
REVOKE ALL ON SCHEMA tahsili FROM tahsili_runtime;
REVOKE ALL ON ALL TABLES IN SCHEMA tahsili FROM tahsili_runtime;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA tahsili FROM tahsili_runtime;

-- Only a minimal server-side lookup may bypass the initial deny-by-default policies.
-- This function is NOT an authentication mechanism; callers must verify the subject first.
CREATE FUNCTION tahsili.lookup_active_account(p_subject text)
RETURNS TABLE(id uuid, school_id uuid, auth_subject text, role text, status text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT a.id, a.school_id, a.auth_subject, a.role, a.status
  FROM tahsili.accounts AS a
  WHERE a.auth_subject = p_subject
    AND a.status = 'active'
    AND length(p_subject) BETWEEN 1 AND 512
$function$;

REVOKE ALL ON FUNCTION tahsili.lookup_active_account(text) FROM PUBLIC;
GRANT USAGE ON SCHEMA tahsili TO tahsili_runtime;
GRANT EXECUTE ON FUNCTION tahsili.lookup_active_account(text) TO tahsili_runtime;
COMMIT;
