ALTER TYPE "chats"."turn_started_by" ADD VALUE 'automation';--> statement-breakpoint
ALTER TABLE "chats"."turns" ADD COLUMN "automation_run_id" uuid;--> statement-breakpoint
ALTER TABLE "automations" ADD COLUMN "dev_agent_id" uuid;--> statement-breakpoint
ALTER TABLE "automations" ADD COLUMN "dev_group_id" uuid;--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_dev_agent_id_agents_id_fk" FOREIGN KEY ("dev_agent_id") REFERENCES "chats"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_dev_group_id_groups_id_fk" FOREIGN KEY ("dev_group_id") REFERENCES "chats"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "turns_automation_run_idx" ON "chats"."turns" USING btree ("automation_run_id") WHERE "chats"."turns"."automation_run_id" is not null;--> statement-breakpoint
CREATE INDEX "automations_dev_agent_idx" ON "automations" USING btree ("dev_agent_id") WHERE "automations"."dev_agent_id" is not null;--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_dev_target_check" CHECK (("automations"."dev_agent_id" is null and "automations"."dev_group_id" is null) or ("automations"."dev_agent_id" is not null and "automations"."dev_group_id" is not null and "automations"."target_host_id" is null and "automations"."v2_project_id" is null and "automations"."v2_workspace_id" is null and "automations"."cloud_workspace_id" is null and "automations"."environment_id" is null));