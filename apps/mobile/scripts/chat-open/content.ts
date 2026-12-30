import type { DurableEvent, Item, Turn } from "@superset/chat/protocol";

/** Item counts and first-page sizes from production's 14-day p50, p90 and p99. */
export const SIZES = {
	short: { items: 20, pageKb: 58 },
	p90: { items: 400, pageKb: 516 },
	p99: { items: 6000, pageKb: 1250 },
} as const;
export type ChatSize = keyof typeof SIZES;
export const CHAT_SIZES = Object.keys(SIZES) as ChatSize[];

export const isChatSize = (value: string): value is ChatSize => value in SIZES;

const FIRST_PAGE = 200;
const ITEMS_PER_TURN = 10;
const OLDER_BODY_CHARS = 400;
const STARTED_AT_MS = Date.UTC(2026, 11, 1);

const PROSE =
	"The list keeps its position while older rows load, so the reader stays on the same message. ";
const OUTPUT =
	"  src/components/List/List.tsx:128  const offset = measure(row) + gap;\n";

const repeat = (text: string, chars: number) =>
	text.repeat(Math.ceil(chars / text.length)).slice(0, Math.max(0, chars));

function itemAt(index: number, turnId: string, bodyChars: number): Item {
	const base = {
		id: `${turnId}-item-${index}`,
		startedAtMs: STARTED_AT_MS + index * 4_000,
		completedAtMs: STARTED_AT_MS + index * 4_000 + 3_000,
	};
	switch (index % ITEMS_PER_TURN) {
		case 0:
			return {
				...base,
				kind: "user_message",
				content: [
					{ type: "text", text: `Step ${index}: fix the list offset.` },
				],
			};
		case 1:
			return { ...base, kind: "reasoning", text: repeat(PROSE, 300) };
		case 9:
			return {
				...base,
				kind: "agent_message",
				text: `## Result ${index}\n\n${repeat(PROSE, 500)}\n\n- \`List.tsx\` now measures the row\n- the **offset** test passes\n\n\`\`\`ts\nconst offset = measure(row) + gap;\n\`\`\`\n`,
			};
		case 4:
			return {
				...base,
				kind: "tool_call",
				title: `Edit src/file-${index}.ts`,
				toolKind: "edit",
				toolName: "Edit",
				status: "completed",
				content: [
					{
						type: "diff",
						path: `src/file-${index}.ts`,
						oldText: repeat(OUTPUT, bodyChars / 2),
						newText: repeat(OUTPUT, bodyChars / 2),
					},
				],
			};
		default:
			return {
				...base,
				kind: "tool_call",
				title: `rg "offset" src --line ${index}`,
				toolKind: "execute",
				toolName: "Bash",
				status: "completed",
				rawInput: { command: `rg "offset" src --line ${index}` },
				content: [
					{
						type: "terminal",
						command: `rg "offset" src --line ${index}`,
						output: repeat(OUTPUT, bodyChars),
						exitCode: 0,
					},
				],
			};
	}
}

export type SeedEvent = { seq: number; ts: number; event: DurableEvent };

function eventsWithBodies(items: number, bodyChars: number): SeedEvent[] {
	const events: SeedEvent[] = [];
	const add = (event: DurableEvent, ts: number) =>
		events.push({ seq: events.length + 1, ts, event });
	for (let index = 0; index < items; index += 1) {
		const turnIndex = Math.floor(index / ITEMS_PER_TURN);
		const turnId = `turn-${turnIndex}`;
		const at = STARTED_AT_MS + index * 4_000;
		if (index % ITEMS_PER_TURN === 0) {
			const turn: Turn = {
				id: turnId,
				status: "completed",
				startedAtMs: at,
				completedAtMs: at + ITEMS_PER_TURN * 4_000,
			};
			add({ type: "turn", turn }, at);
		}
		const onFirstPage = index >= items - FIRST_PAGE;
		const chars = onFirstPage
			? bodyChars
			: Math.min(bodyChars, OLDER_BODY_CHARS);
		add({ type: "item", item: itemAt(index, turnId, chars), turnId }, at);
	}
	return events;
}

export const firstPageBytes = (events: readonly SeedEvent[]) =>
	Buffer.byteLength(
		JSON.stringify(
			events.slice(-FIRST_PAGE).map(({ seq, event }) => ({ seq, event })),
		),
	);

/** Synthetic turns of a coding chat, with tool bodies sized so the newest stored page has the target size. */
export function chatEvents(size: ChatSize): SeedEvent[] {
	const { items, pageKb } = SIZES[size];
	const target = pageKb * 1024;
	let bodyChars = target / Math.min(items, FIRST_PAGE);
	for (let pass = 0; pass < 6; pass += 1) {
		const bytes = firstPageBytes(eventsWithBodies(items, bodyChars));
		const bodies = Math.min(items, FIRST_PAGE) * 0.7;
		bodyChars = Math.max(0, Math.round(bodyChars + (target - bytes) / bodies));
	}
	return eventsWithBodies(items, bodyChars);
}
