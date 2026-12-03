-- Audit history is append-only at the database level, not just in application code.
--
-- Rows may never be deleted. The single permitted mutation is the foreign-key
-- action on audit_logs.actor_user_id (ON DELETE SET NULL) when a user account is
-- removed: in that case the historical actor email and role remain intact.
CREATE OR REPLACE FUNCTION karyasetu_audit_logs_append_only()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'audit_logs is append-only: rows cannot be deleted';
  END IF;

  IF NEW.actor_user_id IS NOT NULL
     AND NEW.actor_user_id IS DISTINCT FROM OLD.actor_user_id THEN
    RAISE EXCEPTION 'audit_logs is append-only: actor attribution cannot be changed';
  END IF;

  IF (to_jsonb(OLD) - 'actor_user_id') IS DISTINCT FROM (to_jsonb(NEW) - 'actor_user_id') THEN
    RAISE EXCEPTION 'audit_logs is append-only: rows cannot be modified';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS audit_logs_append_only ON "audit_logs";

CREATE TRIGGER audit_logs_append_only
BEFORE UPDATE OR DELETE ON "audit_logs"
FOR EACH ROW EXECUTE FUNCTION karyasetu_audit_logs_append_only();
