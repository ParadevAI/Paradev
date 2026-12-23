import { TOOL_META, toolKind, toolTitle } from "../eventMap/eventMap.ts";
import type { SessionLog, TranscriptRow } from "../sessionLog/sessionLog.ts";

/** The trace a turn's message shows, in the shape the box runner reports. */
export interface TurnTrace {
	model: string | null;
	updates: Record<string, unknown>[];
	truncated?: true;
}

/** `_meta` key on a tool update: milliseconds since the turn started. */
const AT_META = "dev/at";
export const TRACE_TEXT_MAX = 4_000;
export const TRACE_BYTES_MAX = 200_000;
export const TRACE_UPDATES_MAX = 5_000;

type Content =
	| { type: "text"; text: string }
	| { type: "thinking"; thinking: string; redacted?: boolean }
	| {
			type: "toolCall";
			id: string;
			name: string;
			arguments: Record<string, unknown>;
	  }
	| { type: string };

interface MessageEntry {
	type: "message";
	id?: string;
	timestamp?: string;
	message: {
		role: string;
		model?: string;
		content?: Content[] | string;
		toolCallId?: string;
		isError?: boolean;
	};
}

const isMessageEntry = (entry: unknown): entry is MessageEntry =>
	typeof entry === "object" &&
	entry !== null &&
	(entry as { type?: unknown }).type === "message" &&
	typeof (entry as { message?: unknown }).message === "object";

function cut(value: unknown): unknown {
	if (typeof value === "string")
		return value.length > TRACE_TEXT_MAX
			? `${value.slice(0, TRACE_TEXT_MAX)}… (${value.length - TRACE_TEXT_MAX} more characters)`
			: value;
	if (Array.isArray(value)) return value.map(cut);
	if (value && typeof value === "object")
		return Object.fromEntries(
			Object.entries(value).map(([k, v]) => [k, cut(v)]),
		);
	return value;
}

const textOf = (content: MessageEntry["message"]["content"]) =>
	typeof content === "string"
		? content
		: (content ?? [])
				.flatMap((c) =>
					c.type === "text" ? [(c as { text: string }).text] : [],
				)
				.join("\n");

/** The rows a turn wrote, each pi entry once: a retried step writes its entries again under a new step key. */
export function turnRows(rows: TranscriptRow[], turnId: string) {
	const seen = new Set<string>();
	return rows.filter((row) => {
		if (!row.stepKey.startsWith(`${turnId}:`)) return false;
		const id = (row.entry as { id?: unknown } | null)?.id;
		if (typeof id !== "string") return true;
		if (seen.has(id)) return false;
		seen.add(id);
		return true;
	});
}

/**
 * Maps a turn's session log entries to its trace: the model's text and thinking merged per stretch, and each tool call
 * opened and closed with when it happened. Null when the log has nothing of the turn.
 */
export function turnTraceOf(
	rows: TranscriptRow[],
	turn: { id: string; startedAtMs: number | null },
): TurnTrace | null {
	const entries = turnRows(rows, turn.id)
		.map((row) => row.entry)
		.filter(isMessageEntry);
	if (entries.length === 0) return null;
	const updates: Record<string, unknown>[] = [];
	const models = new Set<string>();
	let bytes = 0;
	let truncated = false;
	const push = (update: Record<string, unknown>) => {
		if (truncated) return;
		const size = JSON.stringify(update).length;
		if (bytes + size > TRACE_BYTES_MAX || updates.length >= TRACE_UPDATES_MAX) {
			truncated = true;
			return;
		}
		bytes += size;
		updates.push(update);
	};
	const chunk = (
		kind: "agent_message_chunk" | "agent_thought_chunk",
		text: string,
	) => {
		const last = updates.at(-1) as
			| { sessionUpdate: string; content: { text: string } }
			| undefined;
		if (last?.sessionUpdate === kind && !truncated) {
			const merged = (last.content.text + text).slice(0, TRACE_TEXT_MAX);
			bytes += merged.length - last.content.text.length;
			last.content = { ...last.content, text: merged };
			return;
		}
		push({
			sessionUpdate: kind,
			content: { type: "text", text: text.slice(0, TRACE_TEXT_MAX) },
		});
	};
	for (const entry of entries) {
		const parsed = entry.timestamp ? Date.parse(entry.timestamp) : Number.NaN;
		const meta =
			turn.startedAtMs !== null && Number.isFinite(parsed)
				? { [AT_META]: Math.max(parsed - turn.startedAtMs, 0) }
				: {};
		const { message } = entry;
		if (message.role === "assistant") {
			if (message.model) models.add(message.model);
			for (const c of Array.isArray(message.content) ? message.content : []) {
				if (c.type === "text" && "text" in c && c.text)
					chunk("agent_message_chunk", c.text);
				else if (
					c.type === "thinking" &&
					"thinking" in c &&
					c.thinking &&
					!c.redacted
				)
					chunk("agent_thought_chunk", c.thinking);
				else if (c.type === "toolCall" && "name" in c)
					push({
						sessionUpdate: "tool_call",
						toolCallId: c.id,
						title: toolTitle(c.name, c.arguments),
						kind: toolKind(c.name),
						status: "in_progress",
						rawInput: cut(c.arguments),
						_meta: { [TOOL_META]: c.name, ...meta },
					});
			}
		} else if (message.role === "toolResult" && message.toolCallId) {
			const text = textOf(message.content);
			push({
				sessionUpdate: "tool_call_update",
				toolCallId: message.toolCallId,
				status: message.isError ? "failed" : "completed",
				...(text
					? {
							content: [
								{ type: "content", content: { type: "text", text: cut(text) } },
							],
						}
					: {}),
				_meta: meta,
			});
		}
	}
	return {
		model: models.size > 0 ? [...models].join(", ") : null,
		updates,
		...(truncated ? { truncated: true as const } : {}),
	};
}

/** The trace of a turn from its session's log; null when the log has nothing of it. */
export async function readTurnTrace(
	log: Pick<SessionLog, "read">,
	turn: { id: string; startedAtMs: number | null },
): Promise<TurnTrace | null> {
	return turnTraceOf(await log.read(), turn);
}
