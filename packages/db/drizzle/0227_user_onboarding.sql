CREATE TABLE "user_onboarding" (
	"user_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"flow" text NOT NULL,
	"step" text NOT NULL,
	"completed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "user_onboarding_user_id_organization_id_flow_step_pk" PRIMARY KEY("user_id","organization_id","flow","step")
);
--> statement-breakpoint
ALTER TABLE "user_onboarding" ADD CONSTRAINT "user_onboarding_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_onboarding" ADD CONSTRAINT "user_onboarding_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "auth"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_onboarding_organization_id_idx" ON "user_onboarding" USING btree ("organization_id");