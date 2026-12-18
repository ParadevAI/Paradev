CREATE INDEX "sessions_agent_idx" ON "chats"."sessions" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "trigger_events_task_idx" ON "chats"."trigger_events" USING btree ("task_id") WHERE "chats"."trigger_events"."task_id" is not null;--> statement-breakpoint
CREATE INDEX "trigger_events_by_user_idx" ON "chats"."trigger_events" USING btree ("by_user_id") WHERE "chats"."trigger_events"."by_user_id" is not null;--> statement-breakpoint
CREATE INDEX "triggers_user_idx" ON "chats"."triggers" USING btree ("user_id") WHERE "chats"."triggers"."user_id" is not null;