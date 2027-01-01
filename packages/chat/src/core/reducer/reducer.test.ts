import { describe, expect, test } from "bun:test";
import type { DurableEnvelope, Envelope } from "../../protocol/envelope";
import type { Item } from "../../protocol/items";
import {
	agentReply,
	displayText,
	emptySnapshot,
	liveStream,
	reduce,
	reduceMany,
} from "./reducer";

let seqCounter = 0;

function durable(
	event: DurableEnvelope["event"],
	epoch = "e1",
): DurableEnvelope {
	seqCounter += 1;
	return {
		v: 1,
		sessionId: "s1",
		ts: 1000 + seqCounter,
		cursor: { epoch, seq: seqCounter },
		event,
	};
}

function itemEvent(item: Item, turnId = "t1", epoch = "e1"): DurableEnvelope {
	return durable({ type: "item", item, turnId }, epoch);
}

function agentMessage(id: string, text: string): Item {
	return { kind: "agent_message", id, text, startedAtMs: 1 };
}

function toolCall(id: string, status: "running" | "completed"): Item {
	return {
		kind: "tool_call",
		id,
		title: `run ${id}`,
		toolKind: "execute",
		toolName: "bash",
		status,
		content: [],
		startedAtMs: 2,
	};
}

function textDelta(itemId: string, append: string): Envelope {
	return {
		v: 1,
		sessionId: "s1",
		ts: 1,
		delta: { type: "text", itemId, append },
	};
}

function seededShuffle<T>(input: readonly T[], seed: number): T[] {
	const result = [...input];
	let state = seed;
	for (let i = result.length - 1; i > 0; i--) {
		state = (state * 1103515245 + 12345) % 2147483648;
		const j = state % (i + 1);
		const a = result[i] as T;
		result[i] = result[j] as T;
		result[j] = a;
	}
	return result;
}

describe("reduce", () => {
	test("upserts items by id and never shrinks", () => {
		seqCounter = 0;
		const running = itemEvent(toolCall("tc1", "running"));
		const done = itemEvent(toolCall("tc1", "completed"));
		const snapshot = reduceMany(emptySnapshot(), [running, done]);
		expect(snapshot.items.size).toBe(1);
		expect((snapshot.items.get("tc1")?.item as { status: string }).status).toBe(
			"completed",
		);
	});

	test("duplicated and re-delivered events converge to the same snapshot", () => {
		seqCounter = 0;
		const events = [
			itemEvent(agentMessage("m1", "hello")),
			itemEvent(toolCall("tc1", "running")),
			itemEvent(toolCall("tc1", "completed")),
			durable({
				type: "turn",
				turn: { id: "t1", status: "completed", startedAtMs: 1 },
			}),
		];
		const clean = reduceMany(emptySnapshot(), events);
		const withDupes = reduceMany(emptySnapshot(), [...events, ...events]);
		expect(withDupes.items).toEqual(clean.items);
		expect(withDupes.turns).toEqual(clean.turns);
		expect(withDupes.cursor).toEqual(clean.cursor);
	});

	test("replay of the full spine equals incremental live application", () => {
		seqCounter = 0;
		const events = [
			itemEvent(agentMessage("m1", "partial")),
			itemEvent(toolCall("tc1", "running")),
			itemEvent(toolCall("tc1", "completed")),
			itemEvent(agentMessage("m1", "partial plus final")),
			durable({
				type: "session",
				session: { status: "idle", harness: "claude-code" },
			}),
		];
		const replayed = reduceMany(emptySnapshot(), events);
		let live = emptySnapshot();
		for (const event of events) live = reduce(live, event);
		expect(live.items).toEqual(replayed.items);
		expect(live.session).toEqual(replayed.session);
		expect(live.cursor).toEqual(replayed.cursor);
	});

	test("spine-only shuffle converges on latest-snapshot-wins per item", () => {
		seqCounter = 0;
		const finalItems = [
			itemEvent(agentMessage("m1", "final text")),
			itemEvent(toolCall("tc1", "completed")),
		];
		const ordered = reduceMany(emptySnapshot(), finalItems);
		for (let seed = 1; seed <= 5; seed++) {
			const shuffled = reduceMany(
				emptySnapshot(),
				seededShuffle(finalItems, seed),
			);
			expect(shuffled.items.get("m1")).toEqual(ordered.items.get("m1"));
			expect(shuffled.items.get("tc1")).toEqual(ordered.items.get("tc1"));
		}
	});

	test("deltas accumulate and the next snapshot supersedes them", () => {
		seqCounter = 0;
		let snapshot = reduceMany(emptySnapshot(), [
			itemEvent(agentMessage("m1", "")),
		]);
		snapshot = reduceMany(snapshot, [
			textDelta("m1", "hel"),
			textDelta("m1", "lo"),
		]);
		expect(displayText(snapshot, "m1")).toBe("hello");
		snapshot = reduce(snapshot, itemEvent(agentMessage("m1", "authoritative")));
		expect(displayText(snapshot, "m1")).toBe("authoritative");
	});

	test("a delta leaves the items and turns maps as they were", () => {
		seqCounter = 0;
		const seeded = reduce(emptySnapshot(), itemEvent(agentMessage("m1", "")));
		const streamed = reduce(seeded, textDelta("m1", "hi"));
		expect(streamed.items).toBe(seeded.items);
		expect(streamed.turns).toBe(seeded.turns);
		expect(displayText(streamed, "m1")).toBe("hi");
		expect(displayText(seeded, "m1")).toBe("");
	});

	test("dropping all deltas still converges via snapshots", () => {
		seqCounter = 0;
		const withDeltas = reduceMany(emptySnapshot(), [
			itemEvent(agentMessage("m1", "")),
			textDelta("m1", "hel"),
			textDelta("m1", "lo"),
			itemEvent(agentMessage("m1", "hello")),
		]);
		seqCounter = 0;
		const spineOnly = reduceMany(emptySnapshot(), [
			itemEvent(agentMessage("m1", "")),
			itemEvent(agentMessage("m1", "hello")),
		]);
		expect(displayText(withDeltas, "m1")).toBe(displayText(spineOnly, "m1"));
		expect(withDeltas.items).toEqual(spineOnly.items);
	});

	test("cross-epoch durable events flag a pending reset and are not applied", () => {
		seqCounter = 0;
		const first = reduceMany(emptySnapshot(), [
			itemEvent(agentMessage("m1", "old")),
		]);
		seqCounter = 0;
		const next = reduce(
			first,
			itemEvent(agentMessage("m2", "new"), "t1", "e2"),
		);
		expect(next.pendingReset).toBe("epoch_changed");
		expect(next.items.has("m2")).toBe(false);
		expect(next.items.has("m1")).toBe(true);
	});

	test("reset envelopes set pendingReset", () => {
		const snapshot = reduce(emptySnapshot(), {
			v: 1,
			sessionId: "s1",
			ts: 1,
			reset: { reason: "journal_missing" },
		});
		expect(snapshot.pendingReset).toBe("journal_missing");
	});
});

describe("background steps", () => {
	const step = (itemId: string, append: string): Envelope => ({
		v: 1,
		sessionId: "s1",
		ts: 1,
		delta: { type: "background", itemId, append },
	});
	const tasks = (...ids: string[]) =>
		durable({
			type: "session",
			session: {
				status: "running",
				harness: "acp",
				backgroundTasks: ids.map((id) => ({
					id,
					kind: "subagent" as const,
					name: id,
					canStop: true,
					startedAtMs: 1,
				})),
			},
		});

	test("a task's step goes when the task leaves the list", () => {
		const running = reduceMany(emptySnapshot(), [
			tasks("subagent:a", "subagent:b"),
			step("subagent:a", "sleep 10"),
			step("subagent:b", "ls"),
		]);
		const idle = reduce(running, tasks("subagent:b"));
		expect(liveStream(idle, "background", "subagent:a")).toBeUndefined();
		expect(liveStream(idle, "background", "subagent:b")).toBe("ls");
	});
});

test("an interrupted turn restores unfinished widget text even after a live delta", () => {
	const turn = { id: "t1", startedAtMs: 1 };
	const text = 'Scheduled.\n\uE200genui\uE202{"display_automation"';
	const snapshot = reduceMany(emptySnapshot(), [
		durable({
			type: "session",
			session: { status: "running", harness: "codex" },
		}),
		durable({ type: "turn", turn: { ...turn, status: "running" } }),
		itemEvent(agentMessage("m", text)),
		textDelta("m", ":"),
	]);
	expect(displayText(snapshot, "m")).toBe("Scheduled.\n");
	const stopped = reduce(
		snapshot,
		durable({ type: "turn", turn: { ...turn, status: "interrupted" } }),
	);
	expect(displayText(stopped, "m")).toBe(`${text}:`);
});

test("one item shows new text when its stream, turn or harness changes", () => {
	const text = "Done.\n::archive-thread";
	const turn = { id: "t1", startedAtMs: 1 };
	const session = (harness: string) =>
		durable({ type: "session", session: { status: "running", harness } });
	const running = reduceMany(emptySnapshot(), [
		session("codex"),
		durable({ type: "turn", turn: { ...turn, status: "running" } }),
		itemEvent(agentMessage("m", text)),
	]);
	const streamed = reduce(running, textDelta("m", "\nMore."));
	const stopped = reduce(
		running,
		durable({ type: "turn", turn: { ...turn, status: "interrupted" } }),
	);
	const otherHarness = reduce(running, session("claude-code"));

	for (const [changed, shown] of [
		[streamed, `${text}\nMore.`],
		[stopped, text],
		[otherHarness, text],
	] as const) {
		expect(changed.items.get("m")?.item).toBe(running.items.get("m")?.item);
		expect(displayText(running, "m")).toBe("Done.\n");
		expect(displayText(changed, "m")).toBe(shown);
	}
});

test("a delta or a tool call elsewhere keeps a settled reply's parsed object", () => {
	const seeded = reduceMany(emptySnapshot(), [
		itemEvent(agentMessage("settled", "Done.")),
		itemEvent(agentMessage("live", "")),
	]);
	const later = reduceMany(seeded, [
		textDelta("live", "Next"),
		itemEvent(toolCall("tc1", "running")),
	]);
	const settled = agentReply(seeded, "settled");
	expect(settled).toEqual({ text: "Done.", metadata: [] });
	expect(agentReply(later, "settled")).toBe(settled);
});

describe("Codex browser completion", () => {
	const marker = '::browser-complete{title="Opened the pilot in Stremio"}';
	const session = (harness: string) =>
		durable({ type: "session", session: { status: "running", harness } });
	test("hides a streaming directive and keeps the following answer on replay", () => {
		const live = reduceMany(emptySnapshot(), [
			session("codex-acp"),
			itemEvent(agentMessage("m", "")),
			textDelta("m", marker.slice(0, 24)),
		]);
		expect(displayText(live, "m")).toBe("");
		const text = `${marker}\n\nDone.`;
		const replay = reduce(live, itemEvent(agentMessage("m", text)));
		expect(displayText(replay, "m").trim()).toBe("Done.");
		expect(replay.items.get("m")?.item).toMatchObject({ text });
	});
	test("leaves reasoning and prompt deltas alone", () => {
		const snapshot = reduceMany(emptySnapshot(), [
			session("codex"),
			itemEvent({
				id: "thought",
				kind: "reasoning",
				text: marker,
				startedAtMs: 1,
			}),
			itemEvent({
				id: "user",
				kind: "user_message",
				content: [],
				startedAtMs: 2,
			}),
			textDelta("user", marker),
		]);
		expect(displayText(snapshot, "thought")).toBe(marker);
		expect(displayText(snapshot, "user")).toBe(marker);
	});
	test("preserves examples, ordinary prose and other harnesses", () => {
		const text = [
			"```",
			marker,
			"```",
			`> ${marker}`,
			`Literal \`${marker}\``,
			`${marker} isn't a command.`,
		].join("\n");
		const codex = reduceMany(emptySnapshot(), [
			session("codex"),
			itemEvent(agentMessage("m", text)),
		]);
		expect(displayText(codex, "m")).toBe(text);
		const other = reduceMany(emptySnapshot(), [
			session("claude-acp"),
			itemEvent(agentMessage("m", marker)),
		]);
		expect(displayText(other, "m")).toBe(marker);
	});
});

describe("MCP replay", () => {
	const oldCall = {
		...toolCall("tc", "completed"),
		toolName: "execute",
		title: "codex_apps: calendar.list_events",
		rawInput: {
			server: "codex_apps",
			tool: "calendar.list_events",
			arguments: {},
		},
		rawOutput: {
			result: { isError: true, content: [{ type: "text", text: "Sign in" }] },
		},
	};
	const replay = (item: Item, harness = "codex-acp") =>
		reduceMany(emptySnapshot(), [
			durable({ type: "session", session: { status: "idle", harness } }),
			itemEvent(item),
		]).items.get("tc")?.item;

	test("recovers old Codex ACP calls before grouping without rewriting the journal", () => {
		expect(replay(oldCall)).toMatchObject({
			toolKind: "other",
			mcpServer: { name: "codex_apps", tool: "calendar.list_events" },
			content: [{ type: "text", text: "Sign in" }],
			status: "failed",
		});
		expect(oldCall).not.toHaveProperty("mcpServer");
	});

	test("recovers dotted ACP titles only when the full tool identity matches", () => {
		const dotted = { ...oldCall, title: "mcp.codex_apps.calendar.list_events" };
		expect(replay(dotted)).toMatchObject({
			toolKind: "other",
			mcpServer: { name: "codex_apps", tool: "calendar.list_events" },
		});
		const mismatch = { ...dotted, title: "mcp.codex_apps.list_events" };
		expect(replay(mismatch)).toBe(mismatch);
	});

	test("recovers calls when a page starts before the first session event", () => {
		const partial = reduce(emptySnapshot(), itemEvent(oldCall));
		const session = durable({
			type: "session",
			session: { status: "idle", harness: "codex-acp" },
		});
		const restored = reduce(partial, session);
		expect(restored.items.get("tc")?.item).toEqual(replay(oldCall));
		expect(partial.items.get("tc")?.item).toBe(oldCall);
		expect(reduce(restored, session).items).toBe(restored.items);
	});

	test("never recovers a plugin from an unrelated adapter or a shell lookalike", () => {
		expect(replay(oldCall, "other")).toBe(oldCall);
		for (const item of [
			{ ...oldCall, title: "Run a command" },
			{ ...oldCall, rawInput: { ...oldCall.rawInput, command: "ls" } },
			{
				...oldCall,
				rawInput: { server: "codex_apps", tool: "calendar.list_events" },
			},
		])
			expect(replay(item)).toBe(item);
	});
});
