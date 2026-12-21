CREATE TYPE "chats"."job_kind" AS ENUM('shell', 'monitor', 'helper');--> statement-breakpoint
CREATE TYPE "chats"."job_status" AS ENUM('running', 'exited', 'lost', 'killed');--> statement-breakpoint
CREATE TYPE "chats"."turn_runtime" AS ENUM('box', 'function');--> statement-breakpoint
CREATE TABLE "chats"."helper_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "chats"."jobs" (
	"id" text NOT NULL,
	"agent_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"turn_id" uuid,
	"kind" "chats"."job_kind" NOT NULL,
	"status" "chats"."job_status" DEFAULT 'running' NOT NULL,
	"exit_code" integer,
	"notify_pattern" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"claimed_at" timestamp with time zone,
	"run_id" uuid,
	"session_id" uuid,
	"description" text,
	"agent_type" text,
	"background" boolean DEFAULT true NOT NULL,
	"waiting_turn_id" uuid,
	"result" text,
	"steps" integer,
	"life_ms" integer,
	"stop_reason" text,
	"notices" integer DEFAULT 0 NOT NULL,
	"notices_since" timestamp with time zone,
	CONSTRAINT "jobs_agent_id_id_pk" PRIMARY KEY("agent_id","id")
);
--> statement-breakpoint
CREATE TABLE "chats"."owner_notes" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"text" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chats"."sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"generation" integer DEFAULT 0 NOT NULL,
	"handover" text,
	"parent_session_id" uuid,
	"name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "runtime" "chats"."turn_runtime" DEFAULT 'box' NOT NULL;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "steps" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "chats"."helper_messages" ADD CONSTRAINT "helper_messages_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "chats"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD CONSTRAINT "jobs_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "chats"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD CONSTRAINT "jobs_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "chats"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD CONSTRAINT "jobs_turn_id_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "chats"."turns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD CONSTRAINT "jobs_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "chats"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD CONSTRAINT "jobs_waiting_turn_id_turns_id_fk" FOREIGN KEY ("waiting_turn_id") REFERENCES "chats"."turns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."owner_notes" ADD CONSTRAINT "owner_notes_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "chats"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD CONSTRAINT "sessions_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "chats"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD CONSTRAINT "sessions_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "chats"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD CONSTRAINT "sessions_parent_session_id_sessions_id_fk" FOREIGN KEY ("parent_session_id") REFERENCES "chats"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "helper_messages_session_idx" ON "chats"."helper_messages" USING btree ("session_id","created_at");--> statement-breakpoint
CREATE INDEX "jobs_agent_running_idx" ON "chats"."jobs" USING btree ("agent_id") WHERE "chats"."jobs"."status" = 'running';--> statement-breakpoint
CREATE INDEX "jobs_group_idx" ON "chats"."jobs" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "jobs_turn_idx" ON "chats"."jobs" USING btree ("turn_id") WHERE "chats"."jobs"."turn_id" is not null;--> statement-breakpoint
CREATE INDEX "jobs_waiting_turn_idx" ON "chats"."jobs" USING btree ("waiting_turn_id") WHERE "chats"."jobs"."waiting_turn_id" is not null;--> statement-breakpoint
CREATE INDEX "jobs_session_idx" ON "chats"."jobs" USING btree ("session_id") WHERE "chats"."jobs"."session_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_one_open_idx" ON "chats"."sessions" USING btree ("agent_id","group_id") WHERE "chats"."sessions"."parent_session_id" is null and "chats"."sessions"."archived_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_agent_group_generation_idx" ON "chats"."sessions" USING btree ("agent_id","group_id","generation") WHERE "chats"."sessions"."parent_session_id" is null;--> statement-breakpoint
CREATE INDEX "sessions_group_idx" ON "chats"."sessions" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "sessions_agent_idx" ON "chats"."sessions" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "sessions_parent_idx" ON "chats"."sessions" USING btree ("parent_session_id") WHERE "chats"."sessions"."parent_session_id" is not null;--> statement-breakpoint
CREATE INDEX "sessions_id_text_idx" ON "chats"."sessions" USING btree (("id"::text));