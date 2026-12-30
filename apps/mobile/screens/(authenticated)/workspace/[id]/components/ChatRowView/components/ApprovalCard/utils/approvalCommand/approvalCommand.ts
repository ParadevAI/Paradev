import type { ApprovalRequest, Item, ToolCall } from "@superset/chat/protocol";

function inputCommand(tool: ToolCall): string | undefined {
	const raw = tool.rawInput;
	if (typeof raw !== "object" || raw === null) return undefined;
	const input = raw as Record<string, unknown>;
	const command = input.command ?? input.CommandLine;
	return typeof command === "string" ? command : undefined;
}

function terminalCommand(
	content: ApprovalRequest["detail"],
): string | undefined {
	return content?.flatMap((entry) =>
		entry.type === "terminal" && entry.command.trim() ? [entry.command] : [],
	)[0];
}

/** The command a shell approval would run, from wherever the harness put it. */
export function approvalCommand(
	approval: ApprovalRequest,
	target: Item | undefined,
): string | undefined {
	if (target?.kind !== "tool_call") return undefined;
	const tool = target as ToolCall;
	if (tool.toolKind !== "execute") return undefined;
	const input = inputCommand(tool);
	if (input?.trim()) return input;
	return terminalCommand(tool.content) ?? terminalCommand(approval.detail);
}
