import {
	isAfterTarget,
	type OutboxEntry,
	pendingInput,
	stoppedByUser,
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
	| {
			kind: "item";
			key: string;
			item: Item;
			afterTarget?: boolean;
	  }
	| { kind: "tool_run"; key: string; items: ToolCall[] }
	| {
			kind: "turn_status";
			key: string;
			status: TurnStatus;
			message: string | undefined;
	  }
	| { kind: "outbox"; key: string; entry: OutboxEntry }
	| { kind: "turn_end"; key: string; durationMs: number; stopped: boolean }
	| { kind: "working"; key: string; working: WorkingState }
	| {
			kind: "activity";
			key: string;
			rows: ChatRow[];
			/** Set while the running turn's live step is in this row, which then stands in for the working line. */
			working?: WorkingState;
	  };

export interface WorkingState {
	startedAtMs: number;
	/** False for a stored or unconnected copy, whose turn can have ended since. */
	live: boolean;
	phase: "working" | "input" | "background";
	/** The agent asked something but works on without the answer. */
	inputRequested: boolean;
}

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

interface ChatRowsOptions {
	awaitingBackground: boolean;
	live: boolean;
}

function workingState(
	group: TurnGroup,
	turn: Turn,
	{ awaitingBackground, live }: ChatRowsOptions,
): WorkingState {
	const input = pendingInput(group);
	return {
		startedAtMs: turn.startedAtMs,
		live,
		phase:
			input === "waiting"
				? "input"
				: awaitingBackground
					? "background"
					: "working",
		inputRequested: input === "requested",
	};
}

/**
 * Null when nothing measurable passed, or an older host did not say when the
 * turn ended. A crashed host ends its turns when it starts again, so that time
 * is not when the work stopped.
 */
function turnDurationMs(turn: Turn): number | null {
	if (turn.error?.kind === "host_stopped") return null;
	if (turn.status === "running" || turn.completedAtMs === undefined)
		return null;
	const durationMs = turn.completedAtMs - turn.startedAtMs;
	return durationMs >= 1000 ? durationMs : null;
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
 * turn ends with a working line, a finished one with how long it took.
 */
export function chatRows(
	groups: readonly TurnGroup[],
	outbox: readonly OutboxEntry[],
	options: ChatRowsOptions,
): ChatRow[] {
	const rows: ChatRow[] = [];
	const echoed = new Set<string>();
	const itemKeys = new Set<string>();

	for (const group of groups) {
		const turn = group.turn;
		const durationMs = turn && turnDurationMs(turn);
		const stopped = turn !== null && stoppedByUser(turn);
		const lastStop = group.entries.findLastIndex(
			(entry) => entry.kind === "user_stop",
		);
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
				if (stopped && durationMs !== null && index === lastStop) return;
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
		if (durationMs !== null) {
			rows.push({
				kind: "turn_end",
				key: `end:${group.turnId}`,
				durationMs,
				stopped,
			});
		}
		const stopShown =
			turn?.status === "interrupted" &&
			(lastStop !== -1 || (stopped && durationMs !== null));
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
	if (last?.turn?.status === "running") {
		rows.push({
			kind: "working",
			key: `working:${last.turnId}`,
			working: workingState(last, last.turn, options),
		});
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

function isActivityLive(rows: readonly ChatRow[]): boolean {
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

export function lastToolCall(rows: readonly ChatRow[]): ToolCall | undefined {
	for (let index = rows.length - 1; index >= 0; index -= 1) {
		const row = rows[index];
		if (row?.kind === "tool_run") return row.items.at(-1);
		if (row?.kind === "item" && row.item.kind === "tool_call")
			return row.item as ToolCall;
	}
	return undefined;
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
 * A row with a live step takes the working line, so only one line counts.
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
		const above = grouped.at(-1);
		if (
			row.kind === "working" &&
			row.working.phase === "working" &&
			above?.kind === "activity" &&
			isActivityLive(above.rows)
		) {
			grouped[grouped.length - 1] = { ...above, working: row.working };
			continue;
		}
		if (
			row.kind === "item" &&
			above?.kind === "activity" &&
			isAfterTarget(row.item, lastToolCall(above.rows))
		) {
			grouped.push({ ...row, afterTarget: true });
			continue;
		}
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
		case "turn_end":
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
