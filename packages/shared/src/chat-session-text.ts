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

/** A streamed item is journaled once per update; its last version takes its first place. */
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

const CHAT_READ_EVENTS = 200;

/** Null when the terminal is not a chat's. */
export async function readChatTerminalText({
	terminalId,
	maxLines,
	listBindings,
	readSession,
}: {
	terminalId: string;
	maxLines?: number;
	listBindings: () => Promise<
		ReadonlyArray<{ terminalId: string; chatSessionId?: string | null }>
	>;
	readSession: (
		chatSessionId: string,
		limit: number,
	) => Promise<
		| { ok: true; envelopes: readonly ChatSessionEnvelope[] }
		| { ok: false; reset: string }
	>;
}): Promise<{
	terminalId: string;
	chatSessionId: string;
	text: string;
} | null> {
	const bindings = await listBindings();
	const chatSessionId = bindings.find(
		(binding) => binding.terminalId === terminalId,
	)?.chatSessionId;
	if (!chatSessionId) return null;
	const page = await readSession(chatSessionId, CHAT_READ_EVENTS);
	if (!page.ok) {
		throw new Error(
			`Chat session ${chatSessionId} cannot be read: ${page.reset}`,
		);
	}
	const lines = chatSessionLines(page.envelopes).flatMap((line) =>
		line.split("\n"),
	);
	return {
		terminalId,
		chatSessionId,
		text: (maxLines && maxLines > 0 ? lines.slice(-maxLines) : lines).join(
			"\n",
		),
	};
}
