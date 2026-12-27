CREATE TABLE `workspace_archive_defaults` (
	`workspace_id` text PRIMARY KEY NOT NULL,
	`archived_at` integer NOT NULL,
	`retention_hours` integer NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
