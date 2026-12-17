DROP INDEX "chats"."sessions_one_open_idx";--> statement-breakpoint
DROP INDEX "chats"."sessions_agent_group_generation_idx";--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD COLUMN "parent_session_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD CONSTRAINT "sessions_parent_session_id_sessions_id_fk" FOREIGN KEY ("parent_session_id") REFERENCES "chats"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sessions_parent_idx" ON "chats"."sessions" USING btree ("parent_session_id") WHERE "chats"."sessions"."parent_session_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_one_open_idx" ON "chats"."sessions" USING btree ("agent_id","group_id") WHERE "chats"."sessions"."archived_at" is null and "chats"."sessions"."parent_session_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_agent_group_generation_idx" ON "chats"."sessions" USING btree ("agent_id","group_id","generation") WHERE "chats"."sessions"."parent_session_id" is null;