ALTER TABLE "chats"."triggers" DROP CONSTRAINT "triggers_user_id_users_id_fk";
--> statement-breakpoint
DROP INDEX "chats"."triggers_user_idx";--> statement-breakpoint
DROP INDEX "chats"."sessions_trigger_open_idx";--> statement-breakpoint
DROP INDEX "chats"."sessions_trigger_generation_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_trigger_open_idx" ON "chats"."sessions" USING btree ("trigger_id") WHERE "chats"."sessions"."trigger_id" is not null and "chats"."sessions"."parent_session_id" is null and "chats"."sessions"."archived_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_trigger_generation_idx" ON "chats"."sessions" USING btree ("trigger_id","generation") WHERE "chats"."sessions"."trigger_id" is not null and "chats"."sessions"."parent_session_id" is null;--> statement-breakpoint
ALTER TABLE "chats"."triggers" DROP COLUMN "user_id";