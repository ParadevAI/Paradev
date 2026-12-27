ALTER TYPE "public"."environment_build_trigger" ADD VALUE 'release';--> statement-breakpoint
ALTER TABLE "environment_builds" ADD COLUMN "image_digest" text;--> statement-breakpoint
ALTER TABLE "environment_builds" ADD COLUMN "golden_snapshot_id" text;--> statement-breakpoint
ALTER TABLE "environment_builds" ADD COLUMN "bundle_sha" text;