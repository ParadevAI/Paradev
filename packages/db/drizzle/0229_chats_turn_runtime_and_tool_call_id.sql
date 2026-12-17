ALTER TABLE "chats"."messages" ADD COLUMN "tool_call_id" text;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "runtime" "chats"."turn_runtime" DEFAULT 'box' NOT NULL;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "steps" integer DEFAULT 0 NOT NULL;