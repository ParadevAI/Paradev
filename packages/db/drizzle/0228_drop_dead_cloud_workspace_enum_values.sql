ALTER TABLE "cloud_workspaces" ALTER COLUMN "failure_reason" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."cloud_workspace_failure_reason";--> statement-breakpoint
CREATE TYPE "public"."cloud_workspace_failure_reason" AS ENUM('usage_limit', 'needs_paid_plan', 'host_not_ready', 'create_failed', 'sandbox_gone', 'snapshot_expired');--> statement-breakpoint
ALTER TABLE "cloud_workspaces" ALTER COLUMN "failure_reason" SET DATA TYPE "public"."cloud_workspace_failure_reason" USING "failure_reason"::"public"."cloud_workspace_failure_reason";--> statement-breakpoint
ALTER TABLE "cloud_workspaces" ALTER COLUMN "status" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "cloud_workspaces" ALTER COLUMN "status" SET DEFAULT 'provisioning'::text;--> statement-breakpoint
DROP TYPE "public"."cloud_workspace_status";--> statement-breakpoint
CREATE TYPE "public"."cloud_workspace_status" AS ENUM('provisioning', 'failed', 'awake', 'asleep', 'archived');--> statement-breakpoint
ALTER TABLE "cloud_workspaces" ALTER COLUMN "status" SET DEFAULT 'provisioning'::"public"."cloud_workspace_status";--> statement-breakpoint
ALTER TABLE "cloud_workspaces" ALTER COLUMN "status" SET DATA TYPE "public"."cloud_workspace_status" USING "status"::"public"."cloud_workspace_status";--> statement-breakpoint
ALTER TABLE "environment_builds" ALTER COLUMN "trigger" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."environment_build_trigger";--> statement-breakpoint
CREATE TYPE "public"."environment_build_trigger" AS ENUM('manual', 'daily', 'promote');--> statement-breakpoint
ALTER TABLE "environment_builds" ALTER COLUMN "trigger" SET DATA TYPE "public"."environment_build_trigger" USING "trigger"::"public"."environment_build_trigger";