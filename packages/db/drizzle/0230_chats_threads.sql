CREATE TABLE "chats"."agent_plugins" (
	"agent_id" uuid NOT NULL,
	"app" text NOT NULL,
	"group_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_plugins_agent_id_app_pk" PRIMARY KEY("agent_id","app")
);--> statement-breakpoint
CREATE TABLE "chats"."thread_reads" (
	"user_id" uuid NOT NULL,
	"thread_id" uuid NOT NULL,
	"last_read_message_id" uuid NOT NULL,
	"last_read_message_at" timestamp with time zone NOT NULL,
	"last_read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "thread_reads_user_id_thread_id_pk" PRIMARY KEY("user_id","thread_id")
);--> statement-breakpoint
CREATE TABLE "chats"."threads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"task_id" uuid,
	"automation_id" uuid,
	"automation_run_id" uuid,
	"resource_key" text,
	"agent_id" uuid,
	"title" text,
	"created_by" uuid,
	"created_by_agent_id" uuid,
	"last_active_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "threads_id_group_key" UNIQUE("id","group_id"),
	CONSTRAINT "threads_task_or_event_check" CHECK ("chats"."threads"."task_id" is null or ("chats"."threads"."automation_id" is null and "chats"."threads"."automation_run_id" is null and "chats"."threads"."agent_id" is null)),
	CONSTRAINT "threads_trigger_has_event_check" CHECK ("chats"."threads"."automation_id" is null or "chats"."threads"."automation_run_id" is not null),
	CONSTRAINT "threads_title_check" CHECK (("chats"."threads"."task_id" is null) = ("chats"."threads"."title" is not null))
);--> statement-breakpoint
-- Moved up by hand; regenerating restores the old order. The key must exist before threads_task_fk names it, and the
-- foreign keys of the new tables lock automations and group members, which the app locks before chats.messages. The
-- plugins' keys come after the threads', because making a group locks chats.groups, then its members.
ALTER TABLE "chats"."tasks" ADD CONSTRAINT "tasks_task_group_key" UNIQUE("task_id","group_id");--> statement-breakpoint
ALTER TABLE "chats"."thread_reads" ADD CONSTRAINT "thread_reads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."thread_reads" ADD CONSTRAINT "thread_reads_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "chats"."threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."threads" ADD CONSTRAINT "threads_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "chats"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."threads" ADD CONSTRAINT "threads_automation_id_automations_id_fk" FOREIGN KEY ("automation_id") REFERENCES "public"."automations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."threads" ADD CONSTRAINT "threads_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "chats"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."threads" ADD CONSTRAINT "threads_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."threads" ADD CONSTRAINT "threads_created_by_agent_id_agents_id_fk" FOREIGN KEY ("created_by_agent_id") REFERENCES "chats"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."threads" ADD CONSTRAINT "threads_task_fk" FOREIGN KEY ("task_id","group_id") REFERENCES "chats"."tasks"("task_id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."agent_plugins" ADD CONSTRAINT "agent_plugins_member_fk" FOREIGN KEY ("group_id","user_id") REFERENCES "chats"."group_members"("group_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."agent_plugins" ADD CONSTRAINT "agent_plugins_agent_fk" FOREIGN KEY ("agent_id") REFERENCES "chats"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
DROP INDEX "chats"."sessions_one_open_chat_idx";--> statement-breakpoint
ALTER TABLE "chats"."messages" ADD COLUMN "thread_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."questions" ADD COLUMN "thread_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD COLUMN "thread_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "thread_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "joined_turn_id" uuid;--> statement-breakpoint
CREATE INDEX "agent_plugins_member_idx" ON "chats"."agent_plugins" USING btree ("group_id","user_id");--> statement-breakpoint
CREATE INDEX "agent_plugins_user_idx" ON "chats"."agent_plugins" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "thread_reads_thread_idx" ON "chats"."thread_reads" USING btree ("thread_id");--> statement-breakpoint
CREATE UNIQUE INDEX "threads_one_per_task_idx" ON "chats"."threads" USING btree ("task_id") WHERE "chats"."threads"."task_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "threads_one_per_automation_run_idx" ON "chats"."threads" USING btree ("automation_run_id") WHERE "chats"."threads"."automation_run_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "threads_one_per_resource_idx" ON "chats"."threads" USING btree ("automation_id","group_id","resource_key") WHERE "chats"."threads"."resource_key" is not null;--> statement-breakpoint
CREATE INDEX "threads_group_active_idx" ON "chats"."threads" USING btree ("group_id","last_active_at");--> statement-breakpoint
CREATE INDEX "threads_automation_active_idx" ON "chats"."threads" USING btree ("automation_id","last_active_at") WHERE "chats"."threads"."automation_id" is not null;--> statement-breakpoint
CREATE INDEX "threads_agent_idx" ON "chats"."threads" USING btree ("agent_id") WHERE "chats"."threads"."agent_id" is not null;--> statement-breakpoint
ALTER TABLE "chats"."messages" ADD CONSTRAINT "messages_thread_fk" FOREIGN KEY ("thread_id","group_id") REFERENCES "chats"."threads"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."questions" ADD CONSTRAINT "questions_thread_fk" FOREIGN KEY ("thread_id","group_id") REFERENCES "chats"."threads"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD CONSTRAINT "sessions_thread_fk" FOREIGN KEY ("thread_id","group_id") REFERENCES "chats"."threads"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD CONSTRAINT "turns_thread_fk" FOREIGN KEY ("thread_id","group_id") REFERENCES "chats"."threads"("id","group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "messages_main_created_idx" ON "chats"."messages" USING btree ("group_id","created_at") WHERE "chats"."messages"."thread_id" is null;--> statement-breakpoint
CREATE INDEX "messages_thread_created_idx" ON "chats"."messages" USING btree ("thread_id","created_at") WHERE "chats"."messages"."thread_id" is not null;--> statement-breakpoint
CREATE INDEX "questions_thread_idx" ON "chats"."questions" USING btree ("thread_id") WHERE "chats"."questions"."thread_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_one_open_thread_idx" ON "chats"."sessions" USING btree ("agent_id","thread_id") WHERE "chats"."sessions"."kind" = 'chat' and "chats"."sessions"."archived_at" is null and "chats"."sessions"."thread_id" is not null;--> statement-breakpoint
CREATE INDEX "sessions_thread_idx" ON "chats"."sessions" USING btree ("thread_id") WHERE "chats"."sessions"."thread_id" is not null;--> statement-breakpoint
CREATE INDEX "turns_thread_created_idx" ON "chats"."turns" USING btree ("thread_id","created_at") WHERE "chats"."turns"."thread_id" is not null;--> statement-breakpoint
CREATE INDEX "turns_joined_idx" ON "chats"."turns" USING btree ("joined_turn_id") WHERE "chats"."turns"."joined_turn_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_one_open_chat_idx" ON "chats"."sessions" USING btree ("agent_id","group_id") WHERE "chats"."sessions"."kind" = 'chat' and "chats"."sessions"."archived_at" is null and "chats"."sessions"."thread_id" is null;