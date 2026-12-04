CREATE INDEX "agents_organization_idx" ON "chats"."agents" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "agents_group_idx" ON "chats"."agents" USING btree ("group_id") WHERE "chats"."agents"."group_id" is not null;--> statement-breakpoint
CREATE INDEX "messages_author_agent_idx" ON "chats"."messages" USING btree ("author_agent_id") WHERE "chats"."messages"."author_agent_id" is not null;--> statement-breakpoint
CREATE INDEX "messages_question_idx" ON "chats"."messages" USING btree ("question_id") WHERE "chats"."messages"."question_id" is not null;--> statement-breakpoint
CREATE INDEX "questions_task_idx" ON "chats"."questions" USING btree ("task_id") WHERE "chats"."questions"."task_id" is not null;--> statement-breakpoint
CREATE INDEX "turns_group_idx" ON "chats"."turns" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "turns_parent_idx" ON "chats"."turns" USING btree ("parent_turn_id") WHERE "chats"."turns"."parent_turn_id" is not null;