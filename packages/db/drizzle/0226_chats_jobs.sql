CREATE TYPE "chats"."job_kind" AS ENUM('shell', 'monitor', 'helper');--> statement-breakpoint
CREATE TYPE "chats"."job_status" AS ENUM('running', 'exited', 'lost', 'killed');--> statement-breakpoint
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
	CONSTRAINT "jobs_agent_id_id_pk" PRIMARY KEY("agent_id","id")
);
--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD CONSTRAINT "jobs_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "chats"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD CONSTRAINT "jobs_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "chats"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."jobs" ADD CONSTRAINT "jobs_turn_id_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "chats"."turns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "jobs_agent_running_idx" ON "chats"."jobs" USING btree ("agent_id") WHERE "chats"."jobs"."status" = 'running';--> statement-breakpoint
CREATE INDEX "jobs_group_idx" ON "chats"."jobs" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "jobs_turn_idx" ON "chats"."jobs" USING btree ("turn_id") WHERE "chats"."jobs"."turn_id" is not null;