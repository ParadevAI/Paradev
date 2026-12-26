CREATE TYPE "chats"."event_status" AS ENUM('told', 'did', 'skipped', 'failed');--> statement-breakpoint
ALTER TABLE "chats"."messages" ADD COLUMN "tool_call_id" text;--> statement-breakpoint
ALTER TABLE "chats"."messages" ADD COLUMN "automation_run_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."messages" ADD COLUMN "event" jsonb;--> statement-breakpoint
ALTER TABLE "chats"."messages" ADD COLUMN "event_status" "chats"."event_status";--> statement-breakpoint
ALTER TABLE "chats"."messages" ADD COLUMN "event_note" text;--> statement-breakpoint
ALTER TABLE "chats"."messages" ADD COLUMN "automation_change" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "messages_turn_tool_call_idx" ON "chats"."messages" USING btree ("turn_id","tool_call_id") WHERE "chats"."messages"."tool_call_id" is not null;--> statement-breakpoint
CREATE INDEX "messages_text_search_idx" ON "chats"."messages" USING gin (to_tsvector('simple', "text"));--> statement-breakpoint
CREATE UNIQUE INDEX "messages_automation_run_idx" ON "chats"."messages" USING btree ("automation_run_id") WHERE "chats"."messages"."automation_run_id" is not null;