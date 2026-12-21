CREATE TYPE "chats"."event_status" AS ENUM('told', 'did', 'skipped', 'failed');--> statement-breakpoint
ALTER TABLE "chats"."messages" ADD COLUMN "automation_run_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."messages" ADD COLUMN "event" jsonb;--> statement-breakpoint
ALTER TABLE "chats"."messages" ADD COLUMN "event_status" "chats"."event_status";--> statement-breakpoint
ALTER TABLE "chats"."messages" ADD COLUMN "event_note" text;--> statement-breakpoint
ALTER TABLE "chats"."messages" ADD CONSTRAINT "messages_automation_run_id_automation_runs_id_fk" FOREIGN KEY ("automation_run_id") REFERENCES "public"."automation_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "messages_automation_run_idx" ON "chats"."messages" USING btree ("automation_run_id") WHERE "chats"."messages"."automation_run_id" is not null;