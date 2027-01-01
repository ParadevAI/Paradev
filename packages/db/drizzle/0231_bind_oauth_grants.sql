ALTER TABLE "auth"."oauth_access_tokens" ADD COLUMN "revoked" timestamp;--> statement-breakpoint
ALTER TABLE "auth"."oauth_access_tokens" ADD COLUMN "authorization_code_id" text;--> statement-breakpoint
ALTER TABLE "auth"."oauth_access_tokens" ADD COLUMN "confirmation" jsonb;--> statement-breakpoint
ALTER TABLE "auth"."oauth_access_tokens" ADD COLUMN "resources" text[];--> statement-breakpoint
ALTER TABLE "auth"."oauth_access_tokens" ADD COLUMN "requested_user_info_claims" text[];--> statement-breakpoint
ALTER TABLE "auth"."oauth_consents" ADD COLUMN "resources" text[];--> statement-breakpoint
ALTER TABLE "auth"."oauth_consents" ADD COLUMN "requested_user_info_claims" text[];--> statement-breakpoint
ALTER TABLE "auth"."oauth_refresh_tokens" ADD COLUMN "rotated_at" timestamp;--> statement-breakpoint
ALTER TABLE "auth"."oauth_refresh_tokens" ADD COLUMN "rotation_replay_response" text;--> statement-breakpoint
ALTER TABLE "auth"."oauth_refresh_tokens" ADD COLUMN "rotation_replay_expires_at" timestamp;--> statement-breakpoint
ALTER TABLE "auth"."oauth_refresh_tokens" ADD COLUMN "authorization_code_id" text;--> statement-breakpoint
ALTER TABLE "auth"."oauth_refresh_tokens" ADD COLUMN "confirmation" jsonb;--> statement-breakpoint
ALTER TABLE "auth"."oauth_refresh_tokens" ADD COLUMN "resources" text[];--> statement-breakpoint
ALTER TABLE "auth"."oauth_refresh_tokens" ADD COLUMN "requested_user_info_claims" text[];--> statement-breakpoint
ALTER TABLE "auth"."team_members" ADD COLUMN "membership_key" text;--> statement-breakpoint
ALTER TABLE "auth"."teams" ADD COLUMN "member_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "auth"."team_members" ADD CONSTRAINT "team_members_membership_key_unique" UNIQUE("membership_key");