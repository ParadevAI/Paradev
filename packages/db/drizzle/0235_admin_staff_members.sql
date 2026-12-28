CREATE SCHEMA "admin";
--> statement-breakpoint
CREATE TABLE "admin"."staff_members" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"added_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
