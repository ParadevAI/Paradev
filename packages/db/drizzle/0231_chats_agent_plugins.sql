CREATE TABLE "chats"."agent_plugins" (
	"agent_id" uuid NOT NULL,
	"app" text NOT NULL,
	"group_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_plugins_agent_id_app_pk" PRIMARY KEY("agent_id","app")
);
--> statement-breakpoint
ALTER TABLE "chats"."agent_plugins" ADD CONSTRAINT "agent_plugins_member_fk" FOREIGN KEY ("group_id","user_id") REFERENCES "chats"."group_members"("group_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chats"."agent_plugins" ADD CONSTRAINT "agent_plugins_agent_fk" FOREIGN KEY ("agent_id") REFERENCES "chats"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_plugins_member_idx" ON "chats"."agent_plugins" USING btree ("group_id","user_id");--> statement-breakpoint
CREATE INDEX "agent_plugins_user_idx" ON "chats"."agent_plugins" USING btree ("user_id");