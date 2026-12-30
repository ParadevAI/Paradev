import { derivePendingApprovals } from "@superset/chat/core";
import type { ApprovalRequest, Item, ToolCall } from "@superset/chat/protocol";
import type { ChatRuntime } from "@superset/chat-runtime";
import {
	type ChatRequest,
	chatRequest,
} from "@superset/shared/chat-session-text";

function canHavePending(chat: ChatRuntime, sessionId: string): boolean {
	const live = chat.live.get(sessionId);
	if (!live || live.state.status === "dead") return false;
	return live.state.status !== "idle" || live.turn?.status === "running";
}

function itemsById(
	chat: ChatRuntime,
	sessionId: string,
	itemIds: string[],
): Map<string, Item> {
	if (itemIds.length === 0) return new Map();
	const bodies = chat.commands.getItemBodies({
		sessionId,
		itemIds,
		nestedSubagents: true,
	});
	return new Map(
		bodies.ok ? bodies.items.map(({ item }) => [item.id, item]) : [],
	);
}

export function approvalById(
	chat: ChatRuntime,
	sessionId: string,
	requestId: string,
): ApprovalRequest | null {
	const item = itemsById(chat, sessionId, [requestId]).get(requestId);
	return item?.kind === "approval_request" ? (item as ApprovalRequest) : null;
}

export function pendingApprovals(
	chat: ChatRuntime,
	sessionId: string,
): ApprovalRequest[] {
	if (!canHavePending(chat, sessionId)) return [];
	const replay = chat.commands.getOutline({ sessionId, nestedSubagents: true });
	if (!replay.ok) return [];
	return derivePendingApprovals({
		items: new Map(
			replay.outline.items.map((stored) => [stored.item.id, stored]),
		),
	});
}

export function pendingRequests(
	chat: ChatRuntime,
	sessionId: string,
): ChatRequest[] {
	const approvals = pendingApprovals(chat, sessionId);
	const targets = itemsById(
		chat,
		sessionId,
		approvals.flatMap(({ targetItemId }) => targetItemId ?? []).slice(0, 100),
	);
	return approvals.map((approval) => {
		const target = targets.get(approval.targetItemId ?? "");
		return chatRequest(
			approval,
			target?.kind === "tool_call" ? (target as ToolCall) : undefined,
		);
	});
}
