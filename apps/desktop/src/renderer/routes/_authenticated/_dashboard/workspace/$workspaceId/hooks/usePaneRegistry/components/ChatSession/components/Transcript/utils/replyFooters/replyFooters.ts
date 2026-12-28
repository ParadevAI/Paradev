import { displayText, type SessionSnapshot } from "@superset/chat/core";
import type { AgentMessage } from "@superset/chat/protocol";
import type { TranscriptRow } from "../transcriptRows";

export function responseMarkdown(
	snapshot: SessionSnapshot,
	ids: readonly string[],
) {
	return ids
		.map((id) => {
			const lines = displayText(snapshot, id).split(/\r\n?|\n/);
			let start = 0;
			let end = lines.length;
			while (start < end && !lines[start]?.trim()) start++;
			while (end > start && !lines[end - 1]?.trim()) end--;
			return lines.slice(start, end).join("\n");
		})
		.filter(Boolean)
		.join("\n\n");
}

export function replyFooters(rows: readonly TranscriptRow[]): TranscriptRow[] {
	const placed: TranscriptRow[] = [];
	const ids = new Set<string>();
	let last: AgentMessage | undefined;
	let running = false;
	let partial = false;

	function endTurn() {
		if (last && !running && (partial || last.completedAtMs !== undefined)) {
			placed.push({
				kind: "reply_footer",
				key: `reply_footer:${last.id}`,
				groupStart: false,
				item: last,
				replyIds: [...ids],
				partial,
			});
		}
		last = undefined;
		ids.clear();
		running = false;
		partial = false;
	}

	for (const row of rows) {
		const leadingStop =
			row.groupStart && row.kind === "turn_status" && row.userStop;
		if (leadingStop) partial = true;
		if (row.groupStart) endTurn();
		placed.push(row);
		if (row.kind === "working") {
			running = row.running;
			partial ||= row.stopped;
		}
		if (row.kind === "turn_status" && !leadingStop) partial = true;
		if (
			row.kind === "item" &&
			row.item.kind === "agent_message" &&
			!row.item.parentItemId
		) {
			last = row.item as AgentMessage;
			ids.add(last.id);
		}
	}
	endTurn();
	return placed;
}
