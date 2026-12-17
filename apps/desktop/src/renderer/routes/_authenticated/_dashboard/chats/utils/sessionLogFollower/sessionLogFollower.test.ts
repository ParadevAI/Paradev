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

const tool = (seq: number, turnId: string, status: string) => ({
	v: 1,
	sessionId: "s1",
	ts: seq,
	cursor: { epoch: "e1", seq },
	event: {
		type: "item",
		turnId,
		item: {
			id: "call_1",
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

function follow(ticket: () => Promise<SessionLogTicket | null>) {
	const sockets: FakeSocket[] = [];
	const streams: TurnStream[] = [];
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
		now: () => 0,
	});
	const socket = (index: number) => {
		const found = sockets[index];
		if (!found) throw new Error(`no socket ${index}`);
		return found;
	};
	return { sockets, socket, streams, stop };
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
});
