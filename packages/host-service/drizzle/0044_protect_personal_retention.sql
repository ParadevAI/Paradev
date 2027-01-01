-- Older hosts only read whole days. Keep the original floor for users without a preference.
UPDATE host_settings
SET legacy_archive_retention_floor_hours = CASE archived_workspace_retention_days
  WHEN 7 THEN 168 WHEN 3 THEN 72 ELSE 24 END,
  archived_workspace_retention_days = 7
WHERE id = 1 AND legacy_archive_retention_floor_hours IS NULL;
--> statement-breakpoint
CREATE TRIGGER initialize_archive_retention
AFTER INSERT ON host_settings
WHEN NEW.id = 1 AND NEW.legacy_archive_retention_floor_hours IS NULL
BEGIN
  UPDATE host_settings
  SET legacy_archive_retention_floor_hours = CASE NEW.archived_workspace_retention_days
    WHEN 7 THEN 168 WHEN 3 THEN 72 ELSE 24 END,
    archived_workspace_retention_days = 7
  WHERE id = NEW.id;
END;
--> statement-breakpoint
-- Only legacy hosts still write days. An explicit seven days differs from the rollback fallback.
CREATE TRIGGER protect_personal_retention
AFTER UPDATE OF archived_workspace_retention_days ON host_settings
WHEN OLD.id = 1 AND OLD.legacy_archive_retention_floor_hours IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'Update the host to change archive retention per user')
  WHERE NEW.archived_workspace_retention_days IS NOT 7;
  UPDATE host_settings SET legacy_archive_retention_floor_hours = 168 WHERE id = NEW.id;
END;
