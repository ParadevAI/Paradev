import {
	isBlockingApproval,
	isPendingApproval,
	type OutboxEntry,
	type TurnGroup,
	toolRunKey,
	transcriptItemKey,
	transcriptTurnStatus,
} from "@superset/chat/core";
import {
	type Item,
	isUsageLimitMessage,
	type Notice,
	type ToolCall,
	type Turn,
	type UserMessage,
} from "@superset/chat/protocol";

export type ChatRow =
	| { kind: "item"; key: string; item: Item }
	| { kind: "tool_run"; key: string; items: ToolCall[] }
	| {
			kind: "turn_status";
			key: string;
			status: TurnStatus;
			message: string | undefined;
	  }
	| { kind: "outbox"; key: string; entry: OutboxEntry }
	| { kind: "working"; key: string }
	| { kind: "activity"; key: string; rows: ChatRow[] };

type TurnStatus =
	| "failed"
	| "interrupted"
	| "paused"
	| "limited"
	| "model_unavailable";

/** Hosts released before they knew this wording send a usage limit as `unknown`. */
function stoppedByUsageLimit(turn: Turn): boolean {
	const kind = turn.error?.kind ?? "unknown";
	if (kind === "usage_limit") return true;
	return kind === "unknown" && isUsageLimitMessage(turn.error?.message ?? "");
}

function endedStatus(turn: Turn, status: "failed" | "interrupted"): TurnStatus {
	if (turn.error?.kind === "host_stopped") return "paused";
	if (status === "failed" && stoppedByUsageLimit(turn)) return "limited";
	if (turn.error?.kind === "model_unavailable") return "model_unavailable";
	return status;
}

function suppressWorkingLine(group: TurnGroup): boolean {
	if (
		group.entries.some(
			(row) =>
				row.kind === "item" &&
				isPendingApproval(row.item) &&
				isBlockingApproval(row.item),
		)
	)
		return true;
	const entry = group.entries.at(-1);
	if (!entry) return false;
	if (entry.kind === "tool_run")
		return entry.items.some((item) => item.status === "running");
	const item = entry.item;
	if (item.kind === "tool_call") return (item as ToolCall).status === "running";
	if (item.kind === "reasoning") return item.completedAtMs === undefined;
	return false;
}

/**
 * The error notice a failed or paused turn also writes, which its status line
 * already says. Returns the notice text, which may add detail to the message.
 */
function repeatedTurnFailure(item: Item, turn: Turn | null): string | null {
	const statusShown =
		turn?.status === "failed" || turn?.error?.kind === "host_stopped";
	if (!statusShown || item.kind !== "notice") return null;
	const notice = item as Notice;
	if (notice.noticeKind !== "error") return null;
	const text = notice.text ?? "";
	const message = turn.error?.message ?? "";
	return text === message || text.startsWith(`${message}\n`) ? text : null;
}

/**
 * One flat list for the transcript. A user message is keyed by its client id
 * so the bubble sent from the outbox and its echo are the same row. A running
 * turn whose newest row does not animate on its own ends with a working line.
 */
export function chatRows(
	groups: readonly TurnGroup[],
	outbox: readonly OutboxEntry[],
): ChatRow[] {
	const rows: ChatRow[] = [];
	const echoed = new Set<string>();
	const itemKeys = new Set<string>();

	for (const group of groups) {
		let failureText: string | undefined;
		group.entries.forEach((entry, index) => {
			if (entry.kind === "item") {
				const repeated = repeatedTurnFailure(entry.item, group.turn);
				if (repeated !== null) {
					failureText = repeated;
					return;
				}
				if (entry.item.kind === "user_message") {
					const clientId = (entry.item as UserMessage).clientId;
					if (clientId) echoed.add(clientId);
				}
				// Older hosts gave every CLI prompt one client id.
				const itemKey = transcriptItemKey(entry.item);
				const key = itemKeys.has(itemKey) ? entry.item.id : itemKey;
				itemKeys.add(key);
				rows.push({ kind: "item", key, item: entry.item });
				return;
			}
			if (entry.kind === "user_stop") {
				rows.push({
					kind: "turn_status",
					key: `stop:${entry.item.id}`,
					status: "interrupted",
					message: undefined,
				});
				return;
			}
			rows.push({
				kind: "tool_run",
				key: toolRunKey(group.turnId, entry.items, index),
				items: entry.items,
			});
		});
		const turn = group.turn;
		const stopShown =
			turn?.status === "interrupted" &&
			group.entries.some((entry) => entry.kind === "user_stop");
		const status = turn && transcriptTurnStatus(turn, group === groups.at(-1));
		if (turn && status && !stopShown) {
			rows.push({
				kind: "turn_status",
				key: `status:${group.turnId}`,
				status: endedStatus(turn, status),
				message: failureText || turn.error?.message,
			});
		}
	}

	const last = groups.at(-1);
	if (last?.turn?.status === "running" && !suppressWorkingLine(last)) {
		rows.push({ kind: "working", key: `working:${last.turnId}` });
	}

	for (const entry of outbox) {
		if (echoed.has(entry.clientId)) continue;
		rows.push({ kind: "outbox", key: entry.clientId, entry });
	}
	return rows;
}

function isActivity(row: ChatRow): boolean {
	if (row.kind === "tool_run") return true;
	if (row.kind !== "item") return false;
	return row.item.kind === "tool_call" || row.item.kind === "reasoning";
}

export function isActivityLive(rows: readonly ChatRow[]): boolean {
	return rows.some((row) => {
		if (row.kind === "tool_run")
			return row.items.some((item) => item.status === "running");
		if (row.kind !== "item") return false;
		if (row.item.kind === "tool_call")
			return (row.item as ToolCall).status === "running";
		return row.item.completedAtMs === undefined;
	});
}

export function activityStepCount(rows: readonly ChatRow[]): number {
	return rows.reduce(
		(count, row) => count + (row.kind === "tool_run" ? row.items.length : 1),
		0,
	);
}

function isAgentMessage(row: ChatRow): boolean {
	return row.kind === "item" && row.item.kind === "agent_message";
}

function foldRun(run: ChatRow[]): ChatRow[] {
	const [first] = run;
	if (!first) return [];
	if (!run.some(isActivity)) return run;
	return [{ kind: "activity", key: `activity:${first.key}`, rows: run }];
}

/**
 * Folds the agent's work between two prompts into one row, keeping only its
 * latest message on screen. Steps after that message fold into a second row.
 */
export function groupActivity(rows: readonly ChatRow[]): ChatRow[] {
	const grouped: ChatRow[] = [];
	let run: ChatRow[] = [];
	const flush = () => {
		const lastMessage = run.findLastIndex(isAgentMessage);
		const message = run[lastMessage];
		if (message) {
			grouped.push(...foldRun(run.slice(0, lastMessage)), message);
			grouped.push(...foldRun(run.slice(lastMessage + 1)));
		} else {
			grouped.push(...foldRun(run));
		}
		run = [];
	};
	for (const row of rows) {
		if (isActivity(row) || isAgentMessage(row)) {
			run.push(row);
			continue;
		}
		flush();
		grouped.push(row);
	}
	flush();
	return grouped;
}

type RowSide = "user" | "agent" | "system";

export type GroupPosition = "single" | "first" | "middle" | "last";

function rowSide(row: ChatRow): RowSide {
	switch (row.kind) {
		case "outbox":
			return "user";
		case "turn_status":
			return "system";
		case "working":
		case "tool_run":
		case "activity":
			return "agent";
		case "item":
			if (row.item.kind === "user_message") return "user";
			if (row.item.kind === "notice") return "system";
			return "agent";
	}
}

export function groupPositions(rows: readonly ChatRow[]): GroupPosition[] {
	const sides = rows.map(rowSide);
	return sides.map((side, index) => {
		const joinsPrevious = side !== "system" && sides[index - 1] === side;
		const joinsNext = side !== "system" && sides[index + 1] === side;
		if (joinsPrevious && joinsNext) return "middle";
		if (joinsPrevious) return "last";
		if (joinsNext) return "first";
		return "single";
	});
}

/** The last agent reply before each of the user's turns, past any activity after it. */
export function lastReplyKeys(rows: readonly ChatRow[]): Set<string> {
	const keys = new Set<string>();
	let lastReply: string | null = null;
	for (const row of rows) {
		if (rowSide(row) !== "agent") {
			if (lastReply) keys.add(lastReply);
			lastReply = null;
			continue;
		}
		if (row.kind === "item" && row.item.kind === "agent_message")
			lastReply = row.key;
	}
	if (lastReply) keys.add(lastReply);
	return keys;
}
