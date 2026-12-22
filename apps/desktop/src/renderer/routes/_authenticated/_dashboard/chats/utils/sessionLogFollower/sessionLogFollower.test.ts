import { describe, expect, test } from "bun:test";
import type { TurnStream } from "@superset/chats-sync";
import {
	followSessionLog,
	LOG_PAGE_SIZE,
	type SessionLogTicket,
} from "./sessionLogFollower";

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

const started = (seq: number, turnId: string) => ({
	v: 1,
	sessionId: "s1",
	ts: seq,
	cursor: { epoch: "e1", seq },
	event: {
		type: "turn",
		turn: { id: turnId, status: "running", startedAtMs: 1 },
	},
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

type Stored = ReturnType<typeof tool> | ReturnType<typeof started>;

/** The realtime service's history route over these logs, which records what is read. */
function history(logs: Record<string, Stored[]>) {
	const reads: string[] = [];
	const state = { down: false };
	const fetch = (async (input: string) => {
		const url = new URL(input);
		const sessionId = url.pathname.split("/").at(-2) ?? "";
		const [, before] = (url.searchParams.get("before") ?? "").split(":");
		reads.push(`${sessionId}<${before ?? "end"}`);
		if (state.down) return new Response(null, { status: 503 });
		const limit = Number(url.searchParams.get("limit"));
		const rows = (logs[sessionId] ?? []).filter(
			(row) => !before || row.cursor.seq < Number(before),
		);
		const envelopes = rows.slice(-limit);
		return Response.json({
			envelopes,
			nextBefore: rows.length > limit ? envelopes[0]?.cursor : null,
		});
	}) as unknown as typeof globalThis.fetch;
	return { fetch, reads, state };
}

function follow(
	ticket: () => Promise<SessionLogTicket | null>,
	clock = { now: 0 },
	log = history({}),
) {
	const sockets: FakeSocket[] = [];
	const streams: TurnStream[] = [];
	const rechecks: (() => void)[] = [];
	const { stop, loadOlder } = followSessionLog({
		ticket,
		turnId: "t1",
		onStream: (stream) => streams.push(stream),
		fetch: log.fetch,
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
		await settle();
	};
	return { sockets, socket, streams, stop, loadOlder, recheck };
}

function tickets(...given: (SessionLogTicket | null)[]) {
	return async () => (given.length > 1 ? given.shift() : given[0]) ?? null;
}

describe("followSessionLog", () => {
	test("streams the turn's tool calls from the log, and goes on from the cursor after a drop", async () => {
		const { sockets, socket, streams, stop } = follow(async () => TICKET);
		await settle();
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

	test("the newest page of a long session is read, then only what is new is streamed", async () => {
		const log = history({
			s1: Array.from({ length: 1_000 }, (_, i) =>
				tool(i + 1, i < 990 ? "t0" : "t1", "completed", `call_${i + 1}`),
			).with(990, started(991, "t1") as never),
		});
		const { sockets, streams } = follow(async () => TICKET, undefined, log);
		await settle();
		await settle();
		expect(log.reads).toEqual(["s1<end"]);
		expect(
			sockets.map((s) => new URL(s.url).searchParams.get("since")),
		).toEqual(["e1:1000"]);
		expect(streams.at(-1)?.blocks).toHaveLength(9);
		expect(streams.at(-1)?.older).toBeUndefined();
	});

	test("a turn longer than a page loads a page further back each time, up to its start", async () => {
		const count = LOG_PAGE_SIZE * 2 + 50;
		const log = history({
			s1: [
				tool(1, "t0", "completed", "other"),
				started(2, "t1"),
				...Array.from({ length: count }, (_, i) =>
					tool(i + 3, "t1", "completed", `call_${i}`),
				),
			],
		});
		const { streams, loadOlder } = follow(async () => TICKET, undefined, log);
		await settle();
		await settle();
		expect(streams.at(-1)).toMatchObject({ older: "more" });
		expect(streams.at(-1)?.blocks).toHaveLength(LOG_PAGE_SIZE);

		loadOlder();
		loadOlder();
		expect(streams.at(-1)?.older).toBe("loading");
		await settle();
		await settle();
		expect(streams.at(-1)?.older).toBe("more");
		expect(streams.at(-1)?.blocks).toHaveLength(LOG_PAGE_SIZE * 2);

		loadOlder();
		await settle();
		await settle();
		expect(streams.at(-1)?.older).toBeUndefined();
		expect(streams.at(-1)?.blocks).toHaveLength(count);
		expect(streams.at(-1)?.blocks[0]).toMatchObject({ id: "call_0" });
		loadOlder();
		await settle();
		expect(log.reads).toHaveLength(3);
	});

	test("an older page that fails to load can be asked for again", async () => {
		const log = history({
			s1: Array.from({ length: LOG_PAGE_SIZE + 1 }, (_, i) =>
				tool(i + 1, "t1", "completed", `call_${i}`),
			),
		});
		const { streams, loadOlder } = follow(async () => TICKET, undefined, log);
		await settle();
		await settle();
		log.state.down = true;
		loadOlder();
		await settle();
		await settle();
		expect(streams.at(-1)?.older).toBe("more");
		log.state.down = false;
		loadOlder();
		await settle();
		await settle();
		expect(streams.at(-1)?.blocks).toHaveLength(LOG_PAGE_SIZE + 1);
	});

	test("a reset reads the newest page again, not the whole session", async () => {
		const log = history({ s1: [started(1, "t1"), tool(2, "t1", "running")] });
		const { sockets, socket, streams } = follow(
			async () => TICKET,
			undefined,
			log,
		);
		await settle();
		await settle();
		socket(0).push({
			v: 1,
			sessionId: "s1",
			ts: 1,
			reset: { reason: "epoch_changed" },
		});
		await settle();
		await settle();
		expect(socket(0).closed).toBe(true);
		expect(log.reads).toEqual(["s1<end", "s1<end"]);
		expect(sockets).toHaveLength(2);
		expect(new URL(socket(1).url).searchParams.get("since")).toBe("e1:2");
		expect(streams.at(-1)?.blocks).toHaveLength(1);
	});
});
