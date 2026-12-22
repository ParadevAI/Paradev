CREATE TYPE "chats"."helper_status" AS ENUM('running', 'ended');--> statement-breakpoint
CREATE TYPE "chats"."helper_stop_reason" AS ENUM('completed', 'failed', 'limit', 'stopped', 'lost');--> statement-breakpoint
CREATE TYPE "chats"."helper_type" AS ENUM('researcher', 'planner', 'writer', 'reviewer');--> statement-breakpoint
CREATE TYPE "chats"."job_kind" AS ENUM('shell', 'monitor');--> statement-breakpoint
CREATE TYPE "chats"."job_status" AS ENUM('running', 'done', 'failed', 'killed', 'timed_out', 'lost');--> statement-breakpoint
CREATE TYPE "chats"."session_kind" AS ENUM('chat', 'helper');--> statement-breakpoint
CREATE TYPE "chats"."turn_runtime" AS ENUM('box', 'function');--> statement-breakpoint
CREATE TYPE "chats"."turn_started_by" AS ENUM('message', 'task', 'task_comment', 'ask', 'notice', 'hello', 'added', 'answer', 'automation');--> statement-breakpoint
CREATE TABLE "chats"."helpers" (
	"session_id" uuid PRIMARY KEY NOT NULL,
	"type" "chats"."helper_type" NOT NULL,
	"name" text,
	"description" text NOT NULL,
	"user_id" uuid,
	"waiting_turn_id" uuid,
	"status" "chats"."helper_status" DEFAULT 'running' NOT NULL,
	"stop_reason" "chats"."helper_stop_reason",
	"run_id" uuid NOT NULL,
	"claimed_at" timestamp with time zone,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "helpers_stop_reason_check" CHECK (("chats"."helpers"."status" = 'running') = ("chats"."helpers"."stop_reason" is null))
);
--> statement-breakpoint
CREATE TABLE "chats"."jobs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agent_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"turn_id" uuid,
	"kind" "chats"."job_kind" NOT NULL,
	"status" "chats"."job_status" DEFAULT 'running' NOT NULL,
	"exit_code" integer,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"session_id" uuid,
	"description" text,
	"life_ms" integer,
	"stop_reason" text,
	"notices" integer DEFAULT 0 NOT NULL,
	"notices_since" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "chats"."sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"kind" "chats"."session_kind" NOT NULL,
	"parent_session_id" uuid,
	"previous_session_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "sessions_kind_parent_check" CHECK (("chats"."sessions"."kind" = 'helper') = ("chats"."sessions"."parent_session_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "chats"."agents" ADD COLUMN "box_wake_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chats"."agents" ADD COLUMN "idle_stop_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "automation_run_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "task_note_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "started_by" "chats"."turn_started_by" DEFAULT 'message' NOT NULL;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "runtime" "chats"."turn_runtime" DEFAULT 'box' NOT NULL;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "stop_reason" text;--> statement-breakpoint
ALTER TABLE "automations" ADD COLUMN "dev_agent_id" uuid;--> statement-breakpoint
ALTER TABLE "automations" ADD COLUMN "dev_group_id" uuid;--> statement-breakpoint
ALTER TABLE "automations" ADD COLUMN "created_by_dev" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "automations" ADD COLUMN "trigger_labels" jsonb;--> statement-breakpoint
ALTER TABLE "chats"."helpers" ADD CONSTRAINT "helpers_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "chats"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."helpers" ADD CONSTRAINT "helpers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."helpers" ADD CONSTRAINT "helpers_waiting_turn_id_turns_id_fk" FOREIGN KEY ("waiting_turn_id") REFERENCES "chats"."turns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD CONSTRAINT "jobs_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "chats"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD CONSTRAINT "jobs_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "chats"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD CONSTRAINT "jobs_turn_id_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "chats"."turns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD CONSTRAINT "jobs_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "chats"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD CONSTRAINT "sessions_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "chats"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD CONSTRAINT "sessions_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "chats"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD CONSTRAINT "sessions_parent_session_id_sessions_id_fk" FOREIGN KEY ("parent_session_id") REFERENCES "chats"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "helpers_running_idx" ON "chats"."helpers" USING btree ("status") WHERE "chats"."helpers"."status" = 'running';--> statement-breakpoint
CREATE INDEX "helpers_waiting_turn_idx" ON "chats"."helpers" USING btree ("waiting_turn_id") WHERE "chats"."helpers"."waiting_turn_id" is not null;--> statement-breakpoint
CREATE INDEX "jobs_agent_running_idx" ON "chats"."jobs" USING btree ("agent_id") WHERE "chats"."jobs"."status" = 'running';--> statement-breakpoint
CREATE INDEX "jobs_group_idx" ON "chats"."jobs" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "jobs_turn_idx" ON "chats"."jobs" USING btree ("turn_id") WHERE "chats"."jobs"."turn_id" is not null;--> statement-breakpoint
CREATE INDEX "jobs_session_idx" ON "chats"."jobs" USING btree ("session_id") WHERE "chats"."jobs"."session_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_one_open_chat_idx" ON "chats"."sessions" USING btree ("agent_id","group_id") WHERE "chats"."sessions"."kind" = 'chat' and "chats"."sessions"."archived_at" is null;--> statement-breakpoint
CREATE INDEX "sessions_group_idx" ON "chats"."sessions" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "sessions_agent_idx" ON "chats"."sessions" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "sessions_parent_idx" ON "chats"."sessions" USING btree ("parent_session_id") WHERE "chats"."sessions"."parent_session_id" is not null;--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_dev_agent_id_agents_id_fk" FOREIGN KEY ("dev_agent_id") REFERENCES "chats"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_dev_group_id_groups_id_fk" FOREIGN KEY ("dev_group_id") REFERENCES "chats"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tasks_unhandled_time_idx" ON "chats"."tasks" USING btree ("scheduled_at","assignee_agent_id") WHERE "chats"."tasks"."armed_version" is distinct from "chats"."tasks"."schedule_version" and "chats"."tasks"."series_id" is null;--> statement-breakpoint
CREATE INDEX "turns_open_idx" ON "chats"."turns" USING btree ("status") WHERE "chats"."turns"."status" in ('queued', 'running');--> statement-breakpoint
CREATE UNIQUE INDEX "turns_automation_run_idx" ON "chats"."turns" USING btree ("automation_run_id") WHERE "chats"."turns"."automation_run_id" is not null;--> statement-breakpoint
CREATE INDEX "automations_dev_agent_idx" ON "automations" USING btree ("dev_agent_id") WHERE "automations"."dev_agent_id" is not null;--> statement-breakpoint
CREATE INDEX "automations_dev_group_idx" ON "automations" USING btree ("dev_group_id") WHERE "automations"."dev_group_id" is not null;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD CONSTRAINT "turns_started_by_check" CHECK (("chats"."turns"."started_by" <> 'ask' or "chats"."turns"."parent_turn_id" is not null) and ("chats"."turns"."started_by" in ('message', 'task') or "chats"."turns"."prompt" is not null));--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_dev_target_check" CHECK (("automations"."dev_agent_id" is null and "automations"."dev_group_id" is null) or ("automations"."dev_agent_id" is not null and "automations"."dev_group_id" is not null and "automations"."target_host_id" is null and "automations"."v2_project_id" is null and "automations"."v2_workspace_id" is null and "automations"."cloud_workspace_id" is null and "automations"."environment_id" is null));