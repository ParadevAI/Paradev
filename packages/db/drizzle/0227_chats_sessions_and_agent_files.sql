CREATE TYPE "chats"."turn_runtime" AS ENUM('box', 'function');--> statement-breakpoint
CREATE TABLE "chats"."agent_files" (
	"agent_id" uuid NOT NULL,
	"path" text NOT NULL,
	"content" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_files_agent_id_path_pk" PRIMARY KEY("agent_id","path")
);
--> statement-breakpoint
CREATE TABLE "chats"."sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"generation" integer DEFAULT 0 NOT NULL,
	"handover" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "chats"."messages" ADD COLUMN "tool_call_id" text;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "runtime" "chats"."turn_runtime" DEFAULT 'box' NOT NULL;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "steps" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "chats"."agent_files" ADD CONSTRAINT "agent_files_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "chats"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD CONSTRAINT "sessions_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "chats"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD CONSTRAINT "sessions_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "chats"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_one_open_idx" ON "chats"."sessions" USING btree ("agent_id","group_id") WHERE "chats"."sessions"."archived_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_agent_group_generation_idx" ON "chats"."sessions" USING btree ("agent_id","group_id","generation");--> statement-breakpoint
CREATE INDEX "sessions_group_idx" ON "chats"."sessions" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "messages_turn_tool_call_idx" ON "chats"."messages" USING btree ("turn_id","tool_call_id") WHERE "chats"."messages"."tool_call_id" is not null;