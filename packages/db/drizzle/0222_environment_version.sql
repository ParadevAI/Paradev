ALTER TABLE "cloud_workspaces" ADD COLUMN "version" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "environments" ADD COLUMN "version" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
-- Hand-written fill, approved by Satya. Safe to run again right after the API deploy: drive workspaces, and sfo1 environments of an org with a drive workspace, are version 2.
UPDATE "cloud_workspaces" SET "version" = 2 WHERE "drive_name" IS NOT NULL AND "version" < 2;--> statement-breakpoint
UPDATE "environments" e SET "version" = 2
WHERE e."version" < 2
  AND e."region" = 'sfo1'
  AND EXISTS (SELECT 1 FROM "cloud_workspaces" w
              WHERE w."organization_id" = e."organization_id" AND w."drive_name" IS NOT NULL);
