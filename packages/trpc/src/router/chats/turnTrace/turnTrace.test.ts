import { expect, test } from "bun:test";
import type { ChatsTurnTrace } from "@superset/db/schema";
import { turnTrace } from "./turnTrace";

const STARTED = new Date(Date.UTC(2026, 11, 16, 12));

const turnOf = (
	runtime: "box" | "function",
	trace: ChatsTurnTrace | null = null,
) => ({
	id: "turn-1",
	agentId: "dev-1",
	groupId: "chat-1",
	triggerId: null,
	runtime,
	trace,
	createdAt: STARTED,
	startedAt: STARTED,
	endedAt: new Date(STARTED.getTime() + 5_000),
});

const boxTrace: ChatsTurnTrace = {
	model: "claude-sonnet-5-5",
	updates: [
		{
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "Done." },
		},
	],
};

const said = (id: string, text: string) => ({
	type: "message",
	id,
	timestamp: STARTED.toISOString(),
	message: {
		role: "assistant",
		model: "claude-sonnet-5-5",
		content: [{ type: "text", text }],
	},
});

const rowsOf = (entries: unknown[]) =>
	entries.map((entry, i) => ({ seq: i + 1, stepKey: "turn-1:0:1:0", entry }));

const logWith = (entries: unknown[]) => ({
	sessionsOf: async () => ["session-1"],
	logOf: () => ({ read: async () => rowsOf(entries) }),
	keep: async () => {},
});

const unread = {
	sessionsOf: async () => {
		throw new Error("a box turn reads no log");
	},
	logOf: () => {
		throw new Error("a box turn reads no log");
	},
	keep: async () => {
		throw new Error("a box turn's trace is kept already");
	},
};

test("a function turn's trace comes from its session log in a box turn's shape", async () => {
	const log = logWith([
		{
			type: "message",
			id: "a1",
			timestamp: STARTED.toISOString(),
			message: {
				role: "assistant",
				model: "claude-sonnet-5-5",
				content: [{ type: "text", text: "Done." }],
			},
		},
	]);
	expect(await turnTrace(turnOf("function"), log)).toEqual(boxTrace);
});

test("a box turn's trace is the one its runner reported", async () => {
	expect(await turnTrace(turnOf("box", boxTrace), unread)).toBe(boxTrace);
	expect(await turnTrace(turnOf("box"), unread)).toBeNull();
});

test("a session log that fails to read gives no trace", async () => {
	const failing = {
		sessionsOf: async () => ["session-1"],
		logOf: () => ({
			read: async () => {
				throw new Error("Session log transcript failed: 503");
			},
		}),
		keep: async () => {
			throw new Error("a trace that was not read is not kept");
		},
	};
	expect(await turnTrace(turnOf("function"), failing)).toBeNull();
});

test("a turn that spans a rollover shows the steps of every session it ran in, oldest first", async () => {
	const logs: Record<string, unknown[]> = {
		"session-2": [said("a2", " Then the tests.")],
		"session-1": [said("a1", "First the build.")],
	};
	const trace = await turnTrace(turnOf("function"), {
		sessionsOf: async () => ["session-2", "session-1"],
		logOf: (sessionId) => ({ read: async () => rowsOf(logs[sessionId] ?? []) }),
		keep: async () => {},
	});
	expect(trace?.updates).toEqual([
		{
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "First the build. Then the tests." },
		},
	]);
});

test("an ended function turn's trace is kept, so the log is read once; a running turn's is not", async () => {
	const kept: [string, ChatsTurnTrace][] = [];
	const deps = {
		...logWith([said("a1", "Done.")]),
		keep: async (turnId: string, trace: ChatsTurnTrace) => {
			kept.push([turnId, trace]);
		},
	};
	await turnTrace({ ...turnOf("function"), endedAt: null }, deps);
	expect(kept).toEqual([]);
	await turnTrace(turnOf("function"), deps);
	expect(kept).toEqual([["turn-1", boxTrace]]);
});
