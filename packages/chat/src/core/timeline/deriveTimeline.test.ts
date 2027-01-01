import { describe, expect, test } from "bun:test";
import type { DurableEnvelope, Turn } from "../../protocol/envelope";
import type { Item, ToolCall } from "../../protocol/items";
import { emptySnapshot, reduceMany } from "../reducer/reducer";
import {
	collapseWorkLog,
	deriveChildrenByParent,
	derivePendingApprovals,
	deriveQueuedPrompts,
	deriveTimeline,
	pendingInput,
	settledToolCalls,
} from "./deriveTimeline";

function toolCall(
	id: string,
	status: ToolCall["status"],
	startedAtMs: number,
): ToolCall {
	return {
		kind: "tool_call",
		id,
		title: id,
		toolKind: "read",
		toolName: "Read",
		status,
		content: [],
		startedAtMs,
	};
}

function message(id: string, startedAtMs: number): Item {
	return { kind: "agent_message", id, text: id, startedAtMs };
}

let seq = 0;
function env(item: Item, turnId: string): DurableEnvelope {
	seq += 1;
	return {
		v: 1,
		sessionId: "s1",
		ts: seq,
		cursor: { epoch: "e1", seq },
		event: { type: "item", item, turnId },
	};
}

describe("collapseWorkLog", () => {
	test("collapses runs of tool calls and leaves singles inline", () => {
		const items: Item[] = [
			message("m1", 1),
			toolCall("tc1", "completed", 2),
			toolCall("tc2", "completed", 3),
			toolCall("tc3", "declined", 4),
			message("m2", 5),
			toolCall("tc4", "completed", 6),
		];
		const entries = collapseWorkLog(items);
		expect(entries.map((e) => e.kind)).toEqual([
			"item",
			"tool_run",
			"item",
			"item",
		]);
		const run = entries[1];
		if (run?.kind !== "tool_run") throw new Error("expected tool_run");
		expect(run.items.map((i) => i.id)).toEqual(["tc1", "tc2", "tc3"]);
	});

	test("a running tool call joins the run it continues", () => {
		const entries = collapseWorkLog([
			toolCall("tc1", "completed", 1),
			toolCall("tc2", "running", 2),
		]);
		expect(entries.map((e) => e.kind)).toEqual(["tool_run"]);
		const run = entries[0];
		if (run?.kind !== "tool_run") throw new Error("expected tool_run");
		expect(run.items.map((i) => i.id)).toEqual(["tc1", "tc2"]);
	});
});

describe("deriveTimeline", () => {
	test("shows a running turn that has no items yet", () => {
		const turns = new Map([
			["t1", { id: "t1", status: "completed" as const, startedAtMs: 1 }],
			["t2", { id: "t2", status: "running" as const, startedAtMs: 2 }],
		]);
		expect(deriveTimeline({ items: new Map(), turns })).toEqual([
			{ turn: turns.get("t2") ?? null, turnId: "t2", entries: [] },
		]);
	});

	test("groups by turn, sorts items, and orders turns by start", () => {
		seq = 0;
		const snapshot = reduceMany(emptySnapshot(), [
			env(message("m2", 20), "t2"),
			env(message("m1", 10), "t1"),
			env(toolCall("tc1", "completed", 11), "t1"),
			{
				v: 1,
				sessionId: "s1",
				ts: 99,
				cursor: { epoch: "e1", seq: 99 },
				event: {
					type: "turn",
					turn: { id: "t1", status: "completed", startedAtMs: 10 },
				},
			},
			{
				v: 1,
				sessionId: "s1",
				ts: 100,
				cursor: { epoch: "e1", seq: 100 },
				event: {
					type: "turn",
					turn: { id: "t2", status: "running", startedAtMs: 20 },
				},
			},
		]);
		const groups = deriveTimeline(snapshot);
		expect(groups.map((g) => g.turnId)).toEqual(["t1", "t2"]);
		const firstEntry = groups[0]?.entries[0];
		if (firstEntry?.kind !== "item") throw new Error("expected item entry");
		expect(firstEntry.item.id).toBe("m1");
	});

	test("a replayed Claude Code stop is a user_stop entry, not a prompt", () => {
		seq = 0;
		const prompt = (id: string, text: string, startedAtMs: number): Item => ({
			id,
			kind: "user_message",
			startedAtMs,
			content: [{ type: "text", text }],
		});
		const snapshot = reduceMany(emptySnapshot(), [
			env(prompt("p1", "refactor the parser", 10), "h1"),
			env(message("partial", 11), "h1"),
			env(prompt("stop", "[Request interrupted by user]\n", 12), "h2"),
			env(prompt("p2", "only rename it", 13), "h2"),
			env(message("reply", 14), "h2"),
		]);
		const groups = deriveTimeline(snapshot, { harness: "claude-acp" });
		expect(groups[1]?.entries).toEqual([
			{
				kind: "user_stop",
				item: prompt("stop", "[Request interrupted by user]\n", 12),
				stop: "response",
			},
			{ kind: "item", item: prompt("p2", "only rename it", 13) },
			{ kind: "item", item: message("reply", 14) },
		]);
	});

	test("a Claude Code stop at a tool call reads as stopped, without its canned reply", () => {
		seq = 0;
		const stop: Item = {
			id: "stop",
			kind: "user_message",
			startedAtMs: 12,
			content: [
				{ type: "text", text: "[Request interrupted by user for tool use]" },
			],
		};
		const cannedReply: Item = {
			id: "canned",
			kind: "agent_message",
			startedAtMs: 13,
			text: "No response requested.",
		};
		const snapshot = reduceMany(emptySnapshot(), [
			env(toolCall("sleep", "failed", 11), "h1"),
			env(stop, "h1"),
			env(cannedReply, "h1"),
		]);

		const groups = deriveTimeline(snapshot, { harness: "claude-acp" });
		expect(groups[0]?.entries).toEqual([
			{ kind: "item", item: toolCall("sleep", "canceled", 11) },
			{ kind: "user_stop", item: stop as UserMessage, stop: "tool_use" },
		]);

		const split = deriveTimeline(
			reduceMany(emptySnapshot(), [
				env(toolCall("sleep", "failed", 11), "h1"),
				env(stop, "h2"),
			]),
			{ harness: "claude-acp" },
		);
		expect(split[0]?.entries).toEqual([
			{ kind: "item", item: toolCall("sleep", "canceled", 11) },
		]);

		const hiddenStop = deriveTimeline(
			reduceMany(emptySnapshot(), [
				env(toolCall("sleep", "canceled", 11), "h1"),
				env({ ...stop, discarded: true } as Item, "h1"),
				env(cannedReply, "h1"),
			]),
			{ harness: "claude-acp" },
		);
		expect(hiddenStop[0]?.entries).toEqual([
			{ kind: "item", item: toolCall("sleep", "canceled", 11) },
		]);

		const elsewhere = deriveTimeline(snapshot, { harness: "codex" });
		expect(elsewhere[0]?.entries.map((entry) => entry.kind)).toEqual([
			"item",
			"item",
			"item",
		]);
	});
});

describe("deriveTimeline with nested items", () => {
	function subagentTool(id: string, startedAtMs: number): ToolCall {
		return { ...toolCall(id, "completed", startedAtMs), subagent: true };
	}

	test("nestChildItems drops children with a known parent from the top level", () => {
		seq = 0;
		const child: ToolCall = {
			...toolCall("sub:c1:bash-1", "completed", 11),
			parentItemId: "subagent:c1",
		};
		const snapshot = reduceMany(emptySnapshot(), [
			env(subagentTool("subagent:c1", 10), "t1"),
			env(child, "t1"),
			env(message("m1", 12), "t1"),
		]);

		const nested = deriveTimeline(snapshot, { nestChildItems: true });
		const ids = nested[0]?.entries.map((entry) =>
			entry.kind === "item" ? entry.item.id : "run",
		);
		expect(ids).toEqual(["subagent:c1", "m1"]);

		// Without nesting, the child joins its parent's run at the top level.
		const flat = deriveTimeline(snapshot);
		const flatFirst = flat[0]?.entries[0];
		if (flatFirst?.kind !== "tool_run") throw new Error("expected tool_run");
		expect(flatFirst.items.map((item) => item.id)).toEqual([
			"subagent:c1",
			"sub:c1:bash-1",
		]);
	});

	test("a pending subagent approval stays top-level and nests once answered", () => {
		seq = 0;
		const approval: Item = {
			kind: "approval_request",
			id: "approval:sub:c1:bash-1",
			targetItemId: "sub:c1:bash-1",
			title: "Allow Bash?",
			status: "pending",
			startedAtMs: 11,
			parentItemId: "subagent:c1",
		};
		const topLevelIds = (items: Item[]) =>
			deriveTimeline(
				reduceMany(
					emptySnapshot(),
					items.map((item) => env(item, "t1")),
				),
				{ nestChildItems: true },
			)[0]?.entries.map((entry) =>
				entry.kind === "item" ? entry.item.id : "run",
			);

		expect(topLevelIds([subagentTool("subagent:c1", 10), approval])).toEqual([
			"subagent:c1",
			"approval:sub:c1:bash-1",
		]);
		expect(
			topLevelIds([
				subagentTool("subagent:c1", 10),
				{ ...approval, status: "answered", decision: { type: "accept" } },
			]),
		).toEqual(["subagent:c1"]);
	});

	test("a child whose parent is missing stays at the top level", () => {
		seq = 0;
		const orphan: ToolCall = {
			...toolCall("sub:c1:bash-1", "completed", 11),
			parentItemId: "subagent:c1",
		};
		const snapshot = reduceMany(emptySnapshot(), [env(orphan, "t1")]);
		const groups = deriveTimeline(snapshot, { nestChildItems: true });
		expect(groups[0]?.entries.length).toBe(1);
	});
});

describe("deriveChildrenByParent", () => {
	test("groups children under their parent, sorted by start", () => {
		seq = 0;
		const child = (id: string, startedAtMs: number): ToolCall => ({
			...toolCall(id, "completed", startedAtMs),
			parentItemId: "subagent:c1",
		});
		const snapshot = reduceMany(emptySnapshot(), [
			env(subagentParent(), "t1"),
			env(child("b", 2), "t1"),
			env(child("a", 1), "t1"),
			env(message("m1", 3), "t1"),
		]);
		const map = deriveChildrenByParent(snapshot);
		expect(map.get("subagent:c1")?.map((item) => item.id)).toEqual(["a", "b"]);
		expect(map.size).toBe(1);
	});

	test("keeps a list's identity while the parent's children are unchanged", () => {
		seq = 0;
		const child: ToolCall = {
			...toolCall("sub:c1:bash-1", "completed", 2),
			parentItemId: "subagent:c1",
		};
		const first = deriveChildrenByParent(
			reduceMany(emptySnapshot(), [
				env(subagentParent(), "t1"),
				env(child, "t1"),
			]),
		);
		// An unrelated item arrives; the child list itself is untouched.
		const second = deriveChildrenByParent(
			reduceMany(emptySnapshot(), [
				env(subagentParent(), "t1"),
				env(child, "t1"),
				env(message("m1", 3), "t1"),
			]),
			first,
		);
		expect(second.get("subagent:c1")).toBe(first.get("subagent:c1"));
	});

	function subagentParent(): ToolCall {
		return {
			...toolCall("subagent:c1", "completed", 1),
			subagent: true,
		};
	}
});

describe("derivePendingApprovals", () => {
	test("returns pending approvals in order with blocking requests first", () => {
		seq = 0;
		const approval = (
			id: string,
			status: "pending" | "answered",
			startedAtMs: number,
		): Item => ({
			kind: "approval_request",
			id,
			targetItemId: null,
			title: id,
			status,
			startedAtMs,
		});
		const snapshot = reduceMany(emptySnapshot(), [
			env(
				{
					...approval("q", "pending", 0),
					form: { message: "Which color?", fields: [], nonBlocking: true },
				},
				"t1",
			),
			env(approval("a2", "pending", 2), "t1"),
			env(approval("a1", "pending", 1), "t1"),
			env(approval("a3", "answered", 3), "t1"),
		]);
		expect(derivePendingApprovals(snapshot).map((a) => a.id)).toEqual([
			"a1",
			"a2",
			"q",
		]);
	});
});

describe("pendingInput", () => {
	test("a blocking request outranks a question the agent works past", () => {
		const input = (...requests: { nonBlocking?: boolean; status?: string }[]) =>
			pendingInput({
				turn: null,
				turnId: "t1",
				entries: requests.map(({ nonBlocking, status = "pending" }, index) => ({
					kind: "item",
					item: {
						kind: "approval_request",
						id: `a${index}`,
						targetItemId: null,
						title: "Which color?",
						status,
						startedAtMs: index,
						form: { message: "Which color?", fields: [], nonBlocking },
					},
				})),
			});
		expect(input()).toBeUndefined();
		expect(input({ status: "answered" })).toBeUndefined();
		expect(input({ nonBlocking: true })).toBe("requested");
		expect(input({ nonBlocking: true }, {})).toBe("waiting");
	});
});

describe("settledToolCalls", () => {
	test("counts a turn's finished calls, alone or in a run", () => {
		const group = {
			turn: null,
			turnId: "t1",
			entries: collapseWorkLog([
				toolCall("a", "completed", 1),
				message("m", 2),
				toolCall("b", "failed", 3),
				toolCall("c", "running", 4),
			]),
		};
		expect(settledToolCalls(group)).toBe(2);
		expect(settledToolCalls(undefined)).toBe(0);
	});
});

describe("deriveQueuedPrompts", () => {
	function prompt(id: string, extra: Record<string, unknown> = {}): Item {
		return {
			kind: "user_message",
			id,
			startedAtMs: 1,
			content: [{ type: "text", text: id }],
			...extra,
		};
	}

	test("moves queued prompts out of the timeline and drops discarded ones", () => {
		const snapshot = reduceMany(emptySnapshot(), [
			env(prompt("sent"), "t1"),
			env(prompt("waiting", { queued: true }), "q1"),
			env(prompt("dropped", { queued: true }), "q2"),
			env(prompt("dropped", { discarded: true }), "q2"),
		]);

		expect(deriveQueuedPrompts(snapshot).map((item) => item.id)).toEqual([
			"waiting",
		]);
		const timelineIds = deriveTimeline(snapshot).flatMap((group) =>
			group.entries.flatMap((entry) =>
				entry.kind === "item" ? [entry.item.id] : [],
			),
		);
		expect(timelineIds).toEqual(["sent"]);
	});

	test("an older page cannot bring back a discarded prompt", () => {
		const latest = reduceMany(emptySnapshot(), [
			env(prompt("dropped", { discarded: true }), "q2"),
		]);
		const older = reduceMany(emptySnapshot(), [
			env(prompt("dropped", { queued: true }), "q2"),
		]);
		const merged = {
			...latest,
			items: new Map([...older.items, ...latest.items]),
		};
		expect(deriveQueuedPrompts(merged)).toEqual([]);
	});
});

test("a standalone Codex browser completion does not split a tool run or take the reply footer", () => {
	const marker = message('::browser-complete{title="Opened a page"}', 2);
	const entries = collapseWorkLog(
		[
			toolCall("a", "completed", 1),
			marker,
			toolCall("b", "completed", 3),
			message("Done", 4),
		],
		"codex-acp",
	);
	expect(entries.map((e) => e.kind)).toEqual(["tool_run", "item"]);
	expect(collapseWorkLog([marker], "claude-acp")).toHaveLength(1);
});

test("hides metadata-only subagent replies but keeps their attachments", () => {
	const child = { ...message("::archive-thread{}", 2), parentItemId: "parent" };
	const image = {
		...child,
		id: "image",
		attachments: [{ type: "image", path: "a.png", mimeType: "image/png" }],
	};
	const snapshot = reduceMany(emptySnapshot(), [
		env(toolCall("parent", "completed", 1), "t1"),
		env(child, "t1"),
		env(image, "t1"),
	]);
	const session = { status: "idle", harness: "codex-acp" } as const;
	expect(
		deriveChildrenByParent({ ...snapshot, session }).get("parent"),
	).toEqual([{ ...image, text: "" }]);
	expect(collapseWorkLog([child, image], session.harness)).toEqual([
		{ kind: "item", item: { ...image, text: "" } },
	]);
});

test("passes visible reply text to timeline consumers without modifying history", () => {
	const item = message('::browser-complete{title="Preview marker"}\nDone.', 1);
	expect(collapseWorkLog([item], "codex")).toEqual([
		{ kind: "item", item: { ...item, text: "Done." } },
	]);
	expect(item).toMatchObject({
		text: '::browser-complete{title="Preview marker"}\nDone.',
	});
});

test("an unrecognized agent message shape cannot crash the timeline", () => {
	const item: Item = { kind: "agent_message", id: "unknown", startedAtMs: 1 };
	expect(collapseWorkLog([item], "codex")).toEqual([
		{ kind: "item", item: { ...item, text: "" } },
	]);
});

test("a resumed message can receive text deltas after a metadata-only snapshot", () => {
	const item = message("::archive-thread{}", 1);
	const snapshot = reduceMany(emptySnapshot(), [env(item, "t1")]);
	const turns = new Map([
		["t1", { id: "t1", status: "running" as const, startedAtMs: 1 }],
	]);
	const timeline = deriveTimeline({ ...snapshot, turns }, { harness: "codex" });
	expect(timeline[0]?.entries).toEqual([
		{ kind: "item", item: { ...item, text: "" } },
	]);
	const finished = reduceMany(snapshot, [
		env({ ...item, completedAtMs: 2 }, "t1"),
	]);
	expect(
		deriveTimeline({ ...finished, turns }, { harness: "codex" })[0]?.entries,
	).toEqual([]);
});

test("unchanged child replies with metadata keep their projected identity", () => {
	const child = {
		...message("::archive-thread{}\nDone.", 2),
		parentItemId: "parent",
	};
	const first = reduceMany(emptySnapshot(), [
		env(toolCall("parent", "completed", 1), "t1"),
		env(child, "t1"),
	]);
	const session = { status: "idle", harness: "codex-acp" } as const;
	const previous = deriveChildrenByParent({ ...first, session });
	const next = reduceMany(first, [env(message("next", 3), "t1")]);
	expect(
		deriveChildrenByParent({ ...next, session }, previous).get("parent"),
	).toBe(previous.get("parent"));
	expect(
		deriveChildrenByParent(
			{ ...next, session: { ...session, harness: "claude-acp" } },
			previous,
		).get("parent"),
	).toEqual([child]);
});

test("a prompt sent again after a sign-in shows once, without the attempts a replay brings back", () => {
	const prompt = (id: string, startedAtMs: number, clientId?: string): Item =>
		({
			kind: "user_message",
			id,
			clientId,
			startedAtMs,
			content: [{ type: "text", text: "Fix the build" }],
		}) as Item;
	const notice: Item = {
		kind: "notice",
		id: "notice",
		noticeKind: "error",
		text: "Authentication required",
		startedAtMs: 3,
	};
	const snapshot = reduceMany(emptySnapshot(), [
		env(prompt("replayed-1", 1), "history"),
		env(prompt("replayed-2", 2), "history"),
		env(notice, "failed"),
		env(prompt("retry", 4, "c1"), "retry"),
		env(message("done", 5), "retry"),
		env(prompt("asked-again", 6, "c2"), "again"),
	]);
	const turns = new Map<string, Turn>([
		["history", { id: "history", status: "completed", startedAtMs: 1 }],
		[
			"failed",
			{
				id: "failed",
				status: "failed",
				startedAtMs: 3,
				error: { kind: "auth", message: "Authentication required" },
			},
		],
		["retry", { id: "retry", status: "completed", startedAtMs: 4 }],
		["again", { id: "again", status: "running", startedAtMs: 6 }],
	]);
	const shown = deriveTimeline({ ...snapshot, turns }).flatMap((group) =>
		group.entries.map((entry) => entry.kind === "item" && entry.item.id),
	);
	expect(shown).toEqual(["notice", "retry", "done", "asked-again"]);
});

test("the refused-key text of Claude Code is not a reply, and other errors stay", () => {
	const reply = (id: string, text: string): Item => ({
		...message(id, 1),
		text,
	});
	const refused = reply("refused", "Invalid API key · Fix external API key");
	const overloaded = reply("overloaded", "API Error: 529 Overloaded");
	expect(collapseWorkLog([refused, overloaded], "claude-acp")).toEqual([
		{ kind: "item", item: overloaded },
	]);
	expect(collapseWorkLog([refused], "codex")).toHaveLength(1);
});
