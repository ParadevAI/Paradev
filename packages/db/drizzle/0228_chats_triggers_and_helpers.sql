CREATE TYPE "chats"."trigger_event_action" AS ENUM('told', 'acted', 'skipped');--> statement-breakpoint
CREATE TYPE "chats"."trigger_event_status" AS ENUM('pending', 'handled', 'dropped', 'capped');--> statement-breakpoint
CREATE TYPE "chats"."trigger_kind" AS ENUM('task_comments');--> statement-breakpoint
CREATE TABLE "chats"."trigger_batches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"trigger_id" uuid,
	"count" integer NOT NULL,
	"outcome" text,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chats"."trigger_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trigger_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"delivery_id" text NOT NULL,
	"task_id" uuid,
	"title" text NOT NULL,
	"subtitle" text,
	"url" text,
	"payload" jsonb NOT NULL,
	"status" "chats"."trigger_event_status" DEFAULT 'pending' NOT NULL,
	"action" "chats"."trigger_event_action",
	"note" text,
	"batch_id" uuid,
	"by_user_id" uuid,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chats"."triggers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"kind" "chats"."trigger_kind" NOT NULL,
	"user_id" uuid,
	"title" text NOT NULL,
	"instructions" text DEFAULT '' NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"retry_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "chats"."sessions_one_open_idx";--> statement-breakpoint
DROP INDEX "chats"."sessions_agent_group_generation_idx";--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD COLUMN "claimed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD COLUMN "trigger_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD COLUMN "parent_session_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "trigger_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."trigger_batches" ADD CONSTRAINT "trigger_batches_id_turns_id_fk" FOREIGN KEY ("id") REFERENCES "chats"."turns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."trigger_batches" ADD CONSTRAINT "trigger_batches_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "chats"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."trigger_batches" ADD CONSTRAINT "trigger_batches_trigger_id_triggers_id_fk" FOREIGN KEY ("trigger_id") REFERENCES "chats"."triggers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."trigger_events" ADD CONSTRAINT "trigger_events_trigger_id_triggers_id_fk" FOREIGN KEY ("trigger_id") REFERENCES "chats"."triggers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."trigger_events" ADD CONSTRAINT "trigger_events_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "chats"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."trigger_events" ADD CONSTRAINT "trigger_events_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."trigger_events" ADD CONSTRAINT "trigger_events_batch_id_trigger_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "chats"."trigger_batches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."trigger_events" ADD CONSTRAINT "trigger_events_by_user_id_users_id_fk" FOREIGN KEY ("by_user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."triggers" ADD CONSTRAINT "triggers_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "chats"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."triggers" ADD CONSTRAINT "triggers_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "chats"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."triggers" ADD CONSTRAINT "triggers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trigger_batches_group_created_idx" ON "chats"."trigger_batches" USING btree ("group_id","created_at");--> statement-breakpoint
CREATE INDEX "trigger_batches_trigger_idx" ON "chats"."trigger_batches" USING btree ("trigger_id");--> statement-breakpoint
CREATE UNIQUE INDEX "trigger_events_delivery_idx" ON "chats"."trigger_events" USING btree ("trigger_id","delivery_id");--> statement-breakpoint
CREATE INDEX "trigger_events_trigger_status_idx" ON "chats"."trigger_events" USING btree ("trigger_id","status","received_at");--> statement-breakpoint
CREATE INDEX "trigger_events_agent_received_idx" ON "chats"."trigger_events" USING btree ("agent_id","received_at");--> statement-breakpoint
CREATE INDEX "trigger_events_batch_idx" ON "chats"."trigger_events" USING btree ("batch_id") WHERE "chats"."trigger_events"."batch_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "triggers_agent_group_kind_idx" ON "chats"."triggers" USING btree ("agent_id","group_id","kind");--> statement-breakpoint
CREATE INDEX "triggers_group_idx" ON "chats"."triggers" USING btree ("group_id");--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD CONSTRAINT "sessions_trigger_id_triggers_id_fk" FOREIGN KEY ("trigger_id") REFERENCES "chats"."triggers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD CONSTRAINT "sessions_parent_session_id_sessions_id_fk" FOREIGN KEY ("parent_session_id") REFERENCES "chats"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD CONSTRAINT "turns_trigger_id_triggers_id_fk" FOREIGN KEY ("trigger_id") REFERENCES "chats"."triggers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_trigger_open_idx" ON "chats"."sessions" USING btree ("trigger_id") WHERE "chats"."sessions"."trigger_id" is not null and "chats"."sessions"."archived_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_trigger_generation_idx" ON "chats"."sessions" USING btree ("trigger_id","generation") WHERE "chats"."sessions"."trigger_id" is not null;--> statement-breakpoint
CREATE INDEX "sessions_parent_idx" ON "chats"."sessions" USING btree ("parent_session_id") WHERE "chats"."sessions"."parent_session_id" is not null;--> statement-breakpoint
CREATE INDEX "turns_trigger_status_idx" ON "chats"."turns" USING btree ("trigger_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_one_open_idx" ON "chats"."sessions" USING btree ("agent_id","group_id") WHERE "chats"."sessions"."trigger_id" is null and "chats"."sessions"."parent_session_id" is null and "chats"."sessions"."archived_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_agent_group_generation_idx" ON "chats"."sessions" USING btree ("agent_id","group_id","generation") WHERE "chats"."sessions"."trigger_id" is null and "chats"."sessions"."parent_session_id" is null;