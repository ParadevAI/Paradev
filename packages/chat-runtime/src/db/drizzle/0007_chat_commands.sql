CREATE TABLE `chat_commands` (
	`command_id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`item_id` text NOT NULL,
	`client_id` text,
	`ts` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `chat_commands_session_id_idx` ON `chat_commands` (`session_id`);