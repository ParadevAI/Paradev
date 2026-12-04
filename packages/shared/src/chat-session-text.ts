export interface ChatSessionEnvelope {
	event: { type: string } & Record<string, unknown>;
}

interface ChatItem {
	kind?: string;
	text?: string;
	title?: string;
	toolName?: string;
	status?: string;
	content?: Array<{ type?: string; text?: string; name?: string }>;
}

function envelopeLine(envelope: ChatSessionEnvelope): string | null {
	const event = envelope.event;
	if (event.type === "session") {
		const session = event.session as
			| { status?: string; harness?: string }
			| undefined;
		return `[session] ${session?.harness ?? "agent"}: ${session?.status ?? "unknown"}`;
	}
	if (event.type === "turn") {
		const turn = event.turn as { id?: string; status?: string } | undefined;
		return `[turn ${turn?.id ?? ""}] ${turn?.status ?? "unknown"}`.trim();
	}
	if (event.type !== "item") return null;
	const item = event.item as ChatItem | undefined;
	if (!item) return null;
	if (item.kind === "user_message") {
		const parts = (item.content ?? [])
			.map((part) =>
				part.type === "text"
					? part.text
					: part.name
						? `[attachment: ${part.name}]`
						: "",
			)
			.filter(Boolean);
		return `[user] ${parts.join(" ")}`.trim();
	}
	if (item.kind === "agent_message") return `[agent] ${item.text ?? ""}`.trim();
	if (item.kind === "tool_call") {
		return `[tool:${item.toolName ?? "call"}] ${item.title ?? ""} (${item.status ?? "running"})`.trim();
	}
	if (item.kind === "reasoning" && item.text) return `[reasoning] ${item.text}`;
	return `[item:${item.kind ?? "unknown"}]`;
}

/**
 * One line per chat item, session state change or turn state, oldest first.
 * A streamed item is journaled once per update; its latest version stands at
 * the place of its first.
 */
export function chatSessionLines(
	envelopes: readonly ChatSessionEnvelope[],
): string[] {
	const lines: string[] = [];
	const itemIndex = new Map<string, number>();
	const turnLines = new Set<string>();
	let lastSessionLine: string | null = null;
	for (const envelope of envelopes) {
		const line = envelopeLine(envelope);
		if (!line) continue;
		const { type } = envelope.event;
		if (type === "turn") {
			if (turnLines.has(line)) continue;
			turnLines.add(line);
		}
		if (type === "session") {
			if (line === lastSessionLine) continue;
			lastSessionLine = line;
		}
		const itemId = (envelope.event.item as { id?: string } | undefined)?.id;
		if (type === "item" && itemId) {
			const index = itemIndex.get(itemId);
			if (index !== undefined) {
				lines[index] = line;
				continue;
			}
			itemIndex.set(itemId, lines.length);
		}
		lines.push(line);
	}
	return lines;
}
