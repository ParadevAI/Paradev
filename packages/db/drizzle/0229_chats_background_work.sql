CREATE TABLE "chats"."helper_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD COLUMN "session_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD COLUMN "agent_type" text;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD COLUMN "background" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD COLUMN "waiting_turn_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD COLUMN "result" text;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD COLUMN "steps" integer;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD COLUMN "life_ms" integer;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD COLUMN "stop_reason" text;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD COLUMN "notices" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD COLUMN "notices_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chats"."helper_messages" ADD CONSTRAINT "helper_messages_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "chats"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "helper_messages_unread_idx" ON "chats"."helper_messages" USING btree ("session_id","created_at") WHERE "chats"."helper_messages"."read_at" is null;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD CONSTRAINT "jobs_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "chats"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD CONSTRAINT "jobs_waiting_turn_id_turns_id_fk" FOREIGN KEY ("waiting_turn_id") REFERENCES "chats"."turns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "jobs_waiting_turn_idx" ON "chats"."jobs" USING btree ("waiting_turn_id") WHERE "chats"."jobs"."waiting_turn_id" is not null;