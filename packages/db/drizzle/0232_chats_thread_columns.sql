DROP INDEX "chats"."sessions_one_open_chat_idx";--> statement-breakpoint
ALTER TABLE "chats"."messages" ADD COLUMN "thread_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."questions" ADD COLUMN "thread_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."sessions" ADD COLUMN "thread_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "thread_id" uuid;--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "joined_turn_id" uuid;--> statement-breakpoint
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