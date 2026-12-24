import type { RouterOutputs } from "@superset/trpc";

/** The side panel's home, and the pages its cards open. */
export type InfoPage =
	| "home"
	| "tasks"
	| "triggers"
	| "plugins"
	| "memory"
	| "people";

export type ChatTriggers =
	RouterOutputs["chats"]["devAutomations"]["listForChat"];
export type ChatTrigger = ChatTriggers["triggers"][number];
