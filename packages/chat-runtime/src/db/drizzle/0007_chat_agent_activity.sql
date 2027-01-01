CREATE TABLE `chat_agent_activity` (
	`session_id` text PRIMARY KEY NOT NULL,
	`terminal_id` text NOT NULL,
	`started_at` integer NOT NULL,
	`event_type` text NOT NULL,
	`event_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `chat_sessions_local`(`session_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chat_agent_activity_terminal_id_unique` ON `chat_agent_activity` (`terminal_id`);