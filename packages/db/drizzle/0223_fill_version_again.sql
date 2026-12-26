-- The 0222 fill again, for rows that API instances older than 0222 wrote at version 1 after it ran. Rows already at 2 are not touched.
UPDATE "cloud_workspaces" SET "version" = 2 WHERE "drive_name" IS NOT NULL AND "version" < 2;--> statement-breakpoint
UPDATE "environments" e SET "version" = 2
WHERE e."version" < 2
  AND e."region" = 'sfo1'
  AND EXISTS (SELECT 1 FROM "cloud_workspaces" w
              WHERE w."organization_id" = e."organization_id" AND w."drive_name" IS NOT NULL);
