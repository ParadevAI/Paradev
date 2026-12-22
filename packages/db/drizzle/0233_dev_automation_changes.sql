ALTER TABLE "chats"."messages" ADD COLUMN "automation_change" jsonb;--> statement-breakpoint
ALTER TABLE "automations" ADD COLUMN "created_by_dev" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "automations" ADD COLUMN "trigger_labels" jsonb;