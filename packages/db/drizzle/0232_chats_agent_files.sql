CREATE TABLE "chats"."agent_files" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"files" jsonb,
	"read_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chats"."agent_files" ADD CONSTRAINT "agent_files_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "chats"."agents"("id") ON DELETE cascade ON UPDATE no action;