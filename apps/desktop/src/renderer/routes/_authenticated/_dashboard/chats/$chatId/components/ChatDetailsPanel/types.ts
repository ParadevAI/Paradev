import type { RouterOutputs } from "@superset/trpc";

/** What the New Tab beside a chat offers. */
export type ChatTool = "tasks" | "triggers" | "plugins" | "memory" | "people";

export type DetailsPage =
	| { kind: "new-tab" }
	| { kind: ChatTool }
	/** The id of a trigger, or TASK_UPDATES. */
	| { kind: "trigger"; triggerId: string };

export type ChatTriggers =
	RouterOutputs["chats"]["devAutomations"]["listForChat"];
export type ChatTrigger = ChatTriggers["triggers"][number];
