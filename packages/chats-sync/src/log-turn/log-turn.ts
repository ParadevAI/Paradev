import type { ToolKind } from "@agentclientprotocol/sdk";
import {
	askTarget,
	type ToolBlock,
	type TurnStream,
} from "../live-turn/live-turn.ts";

/** A chat-v3 item as a session log sends it (packages/chat/src/protocol), with the fields read here. */
export interface LogItem {
	id: string;
	kind: string;
	parentItemId?: string;
	text?: string;
	title?: string;
	toolKind?: string;
	toolName?: string;
	status?: string;
	content?: { type: string; text?: string; output?: string }[];
	rawInput?: unknown;
}

/** A chat-v3 envelope from a session log's stream: a stored event, a live delta, or a reset. */
export interface LogEnvelope {
	event?: {
		type: string;
		turnId?: string;
		item?: object;
		turn?: { id: string; status: string };
	};
	delta?: unknown;
	reset?: { reason: string };
}

/** What one turn's watcher has seen in the session log: its items by id, in the order they first came. */
export interface LogTurn {
	order: string[];
	items: Record<string, LogItem>;
}

export const EMPTY_LOG_TURN: LogTurn = { order: [], items: {} };

/**
 * Applies one envelope of the session log to what's been seen of the turn `turnId`. An item comes whole each time,
 * so a stored event seen twice changes nothing. Other turns' items, nested items (a helper's), and deltas are left
 * out; a reset starts over, as the log then sends everything again.
 */
export function applyLogEnvelope(
	state: LogTurn,
	turnId: string,
	envelope: LogEnvelope,
): LogTurn {
	if (envelope.reset) return EMPTY_LOG_TURN;
	const event = envelope.event;
	const item = event?.item as LogItem | undefined;
	if (event?.type !== "item" || event.turnId !== turnId || !item) return state;
	if (item.parentItemId) return state;
	return {
		order: item.id in state.items ? state.order : [...state.order, item.id],
		items: { ...state.items, [item.id]: item },
	};
}

/** Puts what came earlier in front; an item both have is the later one's. */
export function joinLogTurns(earlier: LogTurn, later: LogTurn): LogTurn {
	return {
		order: [
			...earlier.order,
			...later.order.filter((id) => !(id in earlier.items)),
		],
		items: { ...earlier.items, ...later.items },
	};
}

/**
 * One page of the session log, as the turn `turnId` sees it. `startsBefore` says the turn did more before the page:
 * the page is of the turn, and its start is not in it.
 */
export function logTurnPage(
	turnId: string,
	envelopes: LogEnvelope[],
): { seen: LogTurn; startsBefore: boolean } {
	return {
		seen: envelopes.reduce(
			(seen, envelope) => applyLogEnvelope(seen, turnId, envelope),
			EMPTY_LOG_TURN,
		),
		startsBefore:
			envelopes.some(({ event }) => event?.turnId === turnId) &&
			!envelopes.some(
				({ event }) =>
					event?.turn?.id === turnId && event.turn.status === "running",
			),
	};
}

const TOOL_STATUS: Record<string, ToolBlock["status"]> = {
	running: "in_progress",
	completed: "completed",
	failed: "failed",
	declined: "failed",
	canceled: "failed",
};

function toolOutput(content: LogItem["content"]): string {
	return (content ?? [])
		.flatMap((part) =>
			part.type === "text"
				? [part.text ?? ""]
				: part.type === "terminal"
					? [part.output ?? ""]
					: [],
		)
		.join("\n");
}

function toolBlock(item: LogItem): ToolBlock {
	return {
		kind: "tool",
		id: item.id,
		title: item.title ?? item.toolName ?? "Tool",
		toolKind: (item.toolKind ?? "other") as ToolKind,
		status: TOOL_STATUS[item.status ?? ""] ?? "pending",
		input: item.rawInput ?? null,
		output: toolOutput(item.content),
		ask: askTarget(item.rawInput),
		...(item.toolName ? { name: item.toolName } : {}),
	};
}

/** The turn as the live view draws it: the Dev's text, thinking and tool calls, as a box turn's stream has them. */
export function logTurnStream(
	state: LogTurn,
	older?: TurnStream["older"],
): TurnStream {
	const blocks: TurnStream["blocks"] = [];
	for (const id of state.order) {
		const item = state.items[id];
		if (!item) continue;
		if (item.kind === "agent_message" && item.text)
			blocks.push({ kind: "text", text: item.text, id });
		else if (item.kind === "reasoning" && item.text)
			blocks.push({ kind: "thought", text: item.text, id });
		else if (item.kind === "tool_call") blocks.push(toolBlock(item));
	}
	return { inTurn: true, blocks, ...(older ? { older } : {}) };
}
