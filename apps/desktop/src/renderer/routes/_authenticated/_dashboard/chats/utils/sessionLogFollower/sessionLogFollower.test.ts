import { describe, expect, test } from "bun:test";
import type { TurnStream } from "@superset/chats-sync";
import { followSessionLog, type SessionLogTicket } from "./sessionLogFollower";

class FakeSocket {
	onopen: (() => void) | null = null;
	onmessage: ((event: { data: unknown }) => void) | null = null;
	onclose: (() => void) | null = null;
	onerror: (() => void) | null = null;
	closed = false;
	constructor(readonly url: string) {}
	close() {
		this.closed = true;
	}
	push(frame: unknown) {
		this.onmessage?.({ data: JSON.stringify(frame) });
	}
	drop() {
		this.onclose?.();
	}
}

const TICKET: SessionLogTicket = {
	sessionId: "s1",
	baseUrl: "http://realtime/v2/agent-runtime",
	ticket: "jwt",
	expiresInSeconds: 900,
};

const ticketFor = (sessionId: string): SessionLogTicket => ({
	...TICKET,
	sessionId,
	ticket: `ticket-for-${sessionId}`,
});

const tool = (seq: number, turnId: string, status: string, id = "call_1") => ({
	v: 1,
	sessionId: "s1",
	ts: seq,
	cursor: { epoch: "e1", seq },
	event: {
		type: "item",
		turnId,
		item: {
			id,
			kind: "tool_call",
			startedAtMs: 1,
			title: "bun test",
			toolKind: "execute",
			toolName: "bash",
			status,
			content: [],
		},
	},
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function follow(
	ticket: () => Promise<SessionLogTicket | null>,
	clock = { now: 0 },
) {
	const sockets: FakeSocket[] = [];
	const streams: TurnStream[] = [];
	const rechecks: (() => void)[] = [];
	const stop = followSessionLog({
		ticket,
		turnId: "t1",
		onStream: (stream) => streams.push(stream),
		createWebSocket: (url) => {
			const socket = new FakeSocket(url);
			sockets.push(socket);
			return socket as unknown as WebSocket;
		},
		wait: (callback) => {
			callback();
			return () => {};
		},
		recheck: (callback) => {
			rechecks.push(callback);
			return () => {};
		},
		now: () => clock.now,
	});
	const socket = (index: number) => {
		const found = sockets[index];
		if (!found) throw new Error(`no socket ${index}`);
		return found;
	};
	const recheck = async () => {
		rechecks.shift()?.();
		await settle();
	};
	return { sockets, socket, streams, stop, recheck };
}

function tickets(...given: (SessionLogTicket | null)[]) {
	return async () => (given.length > 1 ? given.shift() : given[0]) ?? null;
}

describe("followSessionLog", () => {
	test("streams the turn's tool calls from the log, and goes on from the cursor after a drop", async () => {
		const { sockets, socket, streams, stop } = follow(async () => TICKET);
		await settle();
		expect(sockets[0]?.url).toBe(
			"ws://realtime/v2/agent-runtime/sessions/s1/stream?ticket=jwt",
		);
		socket(0).push(tool(1, "t0", "completed"));
		socket(0).push(tool(2, "t1", "running"));
		expect(streams.map((s) => s.blocks)).toMatchObject([
			[{ kind: "tool", title: "bun test", status: "in_progress" }],
		]);

		socket(0).drop();
		await settle();
		expect(sockets[1]?.url).toBe(
			"ws://realtime/v2/agent-runtime/sessions/s1/stream?since=e1%3A2&ticket=jwt",
		);
		socket(1).push(tool(3, "t1", "completed"));
		expect(streams.at(-1)?.blocks).toMatchObject([{ status: "completed" }]);

		stop();
		expect(socket(1).closed).toBe(true);
	});

	test("no session log, or an API without one, shows nothing and throws nothing", async () => {
		const none = follow(async () => null);
		const older = follow(() => Promise.reject(new Error("No procedure")));
		await settle();
		expect([...none.sockets, ...older.sockets]).toEqual([]);
	});

	test("a session made after the turn started is followed once it is there", async () => {
		const { sockets, recheck } = follow(tickets(null, TICKET));
		await settle();
		expect(sockets).toEqual([]);
		await recheck();
		expect(sockets[0]?.url).toBe(
			"ws://realtime/v2/agent-runtime/sessions/s1/stream?ticket=jwt",
		);
	});

	test("after a rollover inside the turn, the new session is followed and the old one's items stay", async () => {
		const { socket, streams, recheck } = follow(
			tickets(ticketFor("s1"), ticketFor("s2")),
		);
		await settle();
		socket(0).push(tool(1, "t1", "completed"));
		await recheck();
		expect(socket(0).closed).toBe(true);
		expect(socket(1).url).toBe(
			"ws://realtime/v2/agent-runtime/sessions/s2/stream?ticket=ticket-for-s2",
		);
		socket(1).push({ reset: { reason: "invalid_cursor" } });
		socket(1).push(tool(1, "t1", "running", "call_2"));
		expect(streams.at(-1)?.blocks).toMatchObject([
			{ status: "completed" },
			{ status: "in_progress" },
		]);
	});

	test("a redial after a rollover never takes the new session's ticket to the old one", async () => {
		const clock = { now: 0 };
		const { sockets, socket } = follow(
			tickets(ticketFor("s1"), ticketFor("s2")),
			clock,
		);
		await settle();
		clock.now = 900_000;
		socket(0).drop();
		await settle();
		await settle();
		expect(sockets.map((s) => s.url)).not.toContain(
			"ws://realtime/v2/agent-runtime/sessions/s1/stream?ticket=ticket-for-s2",
		);
		expect(sockets.at(-1)?.url).toBe(
			"ws://realtime/v2/agent-runtime/sessions/s2/stream?ticket=ticket-for-s2",
		);
	});
});
