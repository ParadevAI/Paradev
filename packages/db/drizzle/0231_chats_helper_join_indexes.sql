DROP INDEX "chats"."helper_messages_unread_idx";--> statement-breakpoint
CREATE INDEX "helper_messages_session_idx" ON "chats"."helper_messages" USING btree ("session_id","created_at");--> statement-breakpoint
CREATE INDEX "jobs_session_idx" ON "chats"."jobs" USING btree ("session_id") WHERE "chats"."jobs"."session_id" is not null;--> statement-breakpoint
CREATE INDEX "sessions_id_text_idx" ON "chats"."sessions" USING btree (("id"::text));