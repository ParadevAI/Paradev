ALTER TABLE `host_settings` ADD `archived_workspace_retention_days` integer;--> statement-breakpoint
ALTER TABLE `workspaces` ADD `teardown_ran_at` integer;