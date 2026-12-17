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

const logWith = (entries: unknown[]) => ({
	sessionsOf: async () => ["session-1"],
	logOf: () => ({
		read: async () =>
			entries.map((entry, i) => ({
				seq: i + 1,
				stepKey: "turn-1:0:1:0",
				entry,
			})),
	}),
});

const unread = {
	sessionsOf: async () => {
		throw new Error("a box turn reads no log");
	},
	logOf: () => {
		throw new Error("a box turn reads no log");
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
	};
	expect(await turnTrace(turnOf("function"), failing)).toBeNull();
});
