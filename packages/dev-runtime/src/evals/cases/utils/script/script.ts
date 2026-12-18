import type { ScriptedReply } from "../../../evalCase/index.ts";

/** One tool call as a scripted answer. */
export const call = (
	tool: string,
	args: Record<string, unknown>,
	sees?: string[],
): ScriptedReply => ({ calls: [{ tool, args }], ...(sees ? { sees } : {}) });

/** The Dev's reply and the empty answer that ends its turn. */
export const replyAndEnd = (text: string, sees?: string[]): ScriptedReply[] => [
	call("reply", { text }, sees),
	{ text: "" },
];

export const loadTool = (query: string): ScriptedReply =>
	call("tool_search", { query });
