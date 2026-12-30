import { toolCallCommand } from "@superset/chat/core";
import type { ApprovalRequest, Item, ToolCall } from "@superset/chat/protocol";

/** The command a shell approval would run, from wherever the harness put it. */
export function approvalCommand(
	approval: ApprovalRequest,
	target: Item | undefined,
): string | undefined {
	if (target?.kind !== "tool_call") return undefined;
	const tool = target as ToolCall;
	if (tool.toolKind !== "execute") return undefined;
	const command = toolCallCommand(tool);
	if (command) return command;
	for (const entry of approval.detail ?? []) {
		if (entry.type === "terminal" && entry.command.trim()) return entry.command;
	}
	return undefined;
}
