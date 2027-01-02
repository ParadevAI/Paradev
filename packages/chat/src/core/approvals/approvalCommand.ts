import {
	type ApprovalRequest,
	type Item,
	isKnownItem,
	type ToolCall,
	type ToolContent,
} from "../../protocol/items";
import { toolCallCommand } from "../shellIntent/shellIntent";

export function shellCall(target: Item | undefined): ToolCall | undefined {
	return target &&
		isKnownItem(target) &&
		target.kind === "tool_call" &&
		target.toolKind === "execute"
		? target
		: undefined;
}

/** The command a shell approval would run, from wherever the harness put it. */
export function approvalCommand(
	approval: ApprovalRequest,
	target: Item | undefined,
): string | undefined {
	const shell = shellCall(target);
	if (!shell) return undefined;
	const command = toolCallCommand(shell);
	if (command) return command;
	for (const entry of approval.detail ?? []) {
		if (entry.type === "terminal" && entry.command.trim()) return entry.command;
	}
	return undefined;
}

/** The title, unless the card already says it with the command or the reason. */
export function titleBesideCommand(
	approval: ApprovalRequest,
	command: string,
): string | undefined {
	return approval.title.trim() !== command.trim() &&
		approval.title !== approval.reason
		? approval.title
		: undefined;
}

export function detailBesideCommand(
	approval: ApprovalRequest,
	command: string,
): ToolContent[] | undefined {
	return approval.detail?.filter(
		(entry) =>
			entry.type !== "terminal" ||
			entry.command !== command ||
			entry.output ||
			entry.exitCode != null,
	);
}

/** What the request says it would do, else the diff of the call it approves. */
export function approvalDetail(
	approval: ApprovalRequest,
	target: Item | undefined,
): ToolContent[] | undefined {
	if (approval.detail?.length) return approval.detail;
	if (!target || !isKnownItem(target) || target.kind !== "tool_call")
		return undefined;
	return target.content.filter((entry) => entry.type === "diff");
}

/** What the closed detail of a request holds. Nothing to open without a detail. */
export function approvalDetailKind(
	detail: readonly ToolContent[] | undefined,
): "changes" | "details" | undefined {
	if (!detail?.length) return undefined;
	return detail.some((entry) => entry.type === "diff") ? "changes" : "details";
}
