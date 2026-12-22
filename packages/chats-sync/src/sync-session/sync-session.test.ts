import { describe, expect, test } from "bun:test";
import type { ChatState } from "@superset/chats-core";
import type {
	Bootstrap,
	RealtimeEvent,
	SyncSignal,
} from "../api-types/api-types.ts";
import { ApiError } from "../http/http.ts";
import type { SocketFactory } from "../realtime/realtime.ts";
import type { SyncStatus } from "../sync-status/sync-status.ts";
import { apiMessage, bootstrap } from "../test-fixtures/test-fixtures.ts";
import { startSync } from "./sync-session.ts";

const CHANNEL = "user:u1";
const jwt = `h.${btoa(JSON.stringify({ exp: 4_000_000_000 })).replace(/=+$/, "")}.s`;

/** One fake channel socket the test pushes frames into. */
function fakeSocket() {
	const listeners = new Map<string, ((event: unknown) => void)[]>();
	let opened = 0;
	const factory: SocketFactory = () => {
		opened++;
		return {
			readyState: 1,
			send: () => {},
			close: () => {},
			addEventListener: (type: string, listener: (event: unknown) => void) =>
				listeners.set(type, [...(listeners.get(type) ?? []), listener]),
		};
	};
	const fire = (frame: unknown) => {
		for (const l of listeners.get("message") ?? [])
			l({ data: JSON.stringify(frame) });
	};
	return { factory, fire, opened: () => opened };
}

const deferred = <T>() => {
	let resolve!: (value: T) => void;
	let reject!: (err: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
};

/** Handled already, so one not yet asked for isn't an unhandled rejection. */
const refused = (error: Error) => {
	const failed = Promise.reject<Bootstrap>(error);
	failed.catch(() => {});
	return failed;
};

const settle = () => new Promise((r) => setTimeout(r, 0));

/** `connectWaitMs` 0: the first bootstrap goes ahead before realtime says hello. */
function setup(bootstraps: Promise<Bootstrap>[], connectWaitMs = 0) {
	let asked = 0;
	const socket = fakeSocket();
	const snapshots: ChatState[] = [];
	const events: RealtimeEvent[] = [];
	const signals: SyncSignal["type"][] = [];
	// Each shown status with how many snapshots had landed by then.
	const statuses: [SyncStatus, number][] = [];
	let unauthorized = 0;
	let loadErrors = 0;
	let tokens = 0;
	const session = startSync({
		api: {
			bootstrap: () => {
				asked++;
				return bootstraps.shift()!;
			},
			realtimeToken: async () => {
				tokens++;
				return { token: jwt, channels: [CHANNEL] };
			},
		},
		realtimeUrl: "ws://rt.test/realtime",
		onSnapshot: (fresh) => snapshots.push(fresh),
		onLoadError: () => loadErrors++,
		onEvent: (event) => events.push(event),
		signal: (s) => signals.push(s.type),
		onConnection: () => {},
		onStatus: (status) => statuses.push([status, snapshots.length]),
		statusDelayMs: 5,
		retryDelaysMs: [10],
		firstConnectionWaitMs: connectWaitMs,
		onUnauthorized: () => unauthorized++,
		socket: socket.factory,
	});
	return {
		session,
		socket,
		snapshots,
		events,
		signals,
		statuses,
		counts: () => ({ unauthorized, loadErrors }),
		tokens: () => tokens,
		bootstraps: () => asked,
	};
}

describe("startSync", () => {
	test("a start is one bootstrap, asked for once realtime is connected", async () => {
		const { session, socket, snapshots, bootstraps } = setup(
			[Promise.resolve(bootstrap())],
			10_000,
		);
		await settle();
		expect(bootstraps()).toBe(0);
		socket.fire({ type: "hello", channel: CHANNEL, seq: 1, resumed: false });
		await settle();
		expect(bootstraps()).toBe(1);
		expect(snapshots).toHaveLength(1);
		session.stop();
	});

	test("a start with realtime slow to connect doesn't wait for it, and catches up once it does", async () => {
		const { session, socket, bootstraps } = setup([
			Promise.resolve(bootstrap()),
			Promise.resolve(bootstrap()),
		]);
		await settle();
		expect(bootstraps()).toBe(1);
		socket.fire({ type: "hello", channel: CHANNEL, seq: 1, resumed: false });
		expect(bootstraps()).toBe(2);
		session.stop();
	});

	test("creating a chat is one bootstrap, whether the app or the server says so first", async () => {
		for (const appFirst of [true, false]) {
			const { session, socket, bootstraps } = setup(
				Array.from({ length: 4 }, () => Promise.resolve(bootstrap())),
			);
			await settle();
			const said = [
				() => session.groupsChanged("g-new"),
				() =>
					socket.fire({
						type: "event",
						channel: CHANNEL,
						seq: 2,
						data: { type: "groups.changed", joinedGroupId: "g-new" },
					}),
			];
			if (!appFirst) said.reverse();
			for (const say of said) say();
			expect(bootstraps()).toBe(2);
			// Another chat, or one the server doesn't name, is a change of its own.
			socket.fire({
				type: "event",
				channel: CHANNEL,
				seq: 3,
				data: { type: "groups.changed", joinedGroupId: "g-other" },
			});
			expect(bootstraps()).toBe(3);
			await settle();
			session.stop();
		}
	});

	test("a chat left and joined again is loaded again", async () => {
		const { session, socket, bootstraps } = setup(
			Array.from({ length: 3 }, () => Promise.resolve(bootstrap())),
		);
		await settle();
		const event = (seq: number, data: object) =>
			socket.fire({ type: "event", channel: CHANNEL, seq, data });
		event(2, { type: "groups.changed", joinedGroupId: "g-trip" });
		event(3, { type: "member.left", groupId: "g-trip", userId: "u1" });
		session.groupsChanged("g-trip");
		expect(bootstraps()).toBe(3);
		await settle();
		session.stop();
	});

	test("an event heard while the bootstrap is in flight is replayed on top of its snapshot", async () => {
		const first = deferred<Bootstrap>();
		const { session, socket, snapshots, events, signals } = setup([
			first.promise,
		]);
		await settle();
		socket.fire({ type: "hello", channel: CHANNEL, seq: 1, resumed: true });
		const late = {
			type: "message.created",
			message: apiMessage({ id: "m-late", at: "2026-10-10T10:00:00.000Z" }),
			task: null,
		} as RealtimeEvent;
		socket.fire({ type: "event", channel: CHANNEL, seq: 2, data: late });
		expect(events).toEqual([late]);
		first.resolve(bootstrap());
		await settle();
		expect(snapshots[0]!.messages.map((m) => m.id)).toContain("m-late");
		expect(signals).toEqual(["event", "bootstrapped"]);
		session.stop();
	});

	test("group.deleted is applied without a re-bootstrap or a new token", async () => {
		const { session, socket, snapshots, events, tokens } = setup([
			Promise.resolve(bootstrap()),
		]);
		await settle();
		socket.fire({ type: "hello", channel: CHANNEL, seq: 1, resumed: true });
		const deleted = {
			type: "group.deleted",
			groupId: "g-trip",
			title: "Trip",
			deletedBy: "u2",
		} as RealtimeEvent;
		socket.fire({ type: "event", channel: CHANNEL, seq: 2, data: deleted });
		await settle();
		expect(events).toEqual([deleted]);
		expect(snapshots).toHaveLength(1);
		expect(tokens()).toBe(1);
		session.stop();
	});

	test("joining or leaving a chat, said by the app or by the server, re-bootstraps on the same socket and token", async () => {
		const { session, socket, snapshots, tokens } = setup([
			Promise.resolve(bootstrap()),
			Promise.resolve(bootstrap()),
			Promise.resolve(bootstrap()),
		]);
		await settle();
		socket.fire({ type: "hello", channel: CHANNEL, seq: 1, resumed: true });
		session.groupsChanged("g-new");
		await settle();
		expect(snapshots).toHaveLength(2);
		socket.fire({
			type: "event",
			channel: CHANNEL,
			seq: 2,
			data: { type: "groups.changed" },
		});
		await settle();
		expect(snapshots).toHaveLength(3);
		expect(tokens()).toBe(1);
		expect(socket.opened()).toBe(1);
		session.stop();
	});

	test("only the most recently started bootstrap lands", async () => {
		const slow = deferred<Bootstrap>();
		const { session, snapshots } = setup([
			slow.promise,
			Promise.resolve(bootstrap({ messages: [] })),
		]);
		await settle();
		await session.refresh();
		slow.resolve(bootstrap());
		await settle();
		expect(snapshots).toHaveLength(1);
		expect(snapshots[0]!.messages).toEqual([]);
		session.stop();
	});

	test("the status reads updating until the bootstrap's snapshot is applied, then live", async () => {
		const first = deferred<Bootstrap>();
		const { session, socket, statuses } = setup([first.promise]);
		await settle();
		socket.fire({ type: "hello", channel: CHANNEL, seq: 1, resumed: true });
		await Bun.sleep(20);
		expect(statuses).toEqual([["updating", 0]]);
		first.resolve(bootstrap());
		await settle();
		expect(statuses).toEqual([
			["updating", 0],
			["live", 1],
		]);
		session.stop();
	});

	test("a quick launch never leaves live", async () => {
		const { session, socket, statuses } = setup([Promise.resolve(bootstrap())]);
		await settle();
		socket.fire({ type: "hello", channel: CHANNEL, seq: 1, resumed: true });
		await Bun.sleep(20);
		expect(statuses).toEqual([]);
		session.stop();
	});

	test("a 401 signs out; other failures are load errors", async () => {
		const a = setup([refused(new ApiError(401, "unauthorized", "no"))]);
		await settle();
		expect(a.counts()).toEqual({ unauthorized: 1, loadErrors: 0 });
		a.session.stop();
		const b = setup([refused(new TypeError("offline"))]);
		await settle();
		expect(b.counts()).toEqual({ unauthorized: 0, loadErrors: 1 });
		b.session.stop();
		// Stopped, it isn't tried again.
		await Bun.sleep(30);
		expect(b.counts()).toEqual({ unauthorized: 0, loadErrors: 1 });
	});

	test("a refresh asked for while a retry waits takes its place; one success ends the retries", async () => {
		const { session, snapshots, counts } = setup([
			refused(new TypeError("offline")),
			Promise.resolve(bootstrap()),
		]);
		await settle();
		expect(counts().loadErrors).toBe(1);
		await session.refresh();
		expect(snapshots.length).toBe(1);
		// The retry that was waiting would have asked again, finding no bootstrap left and failing.
		await Bun.sleep(30);
		expect(counts().loadErrors).toBe(1);
		expect(snapshots.length).toBe(1);
		session.stop();
	});

	test("a failed bootstrap keeps reading updating and is tried again until one lands", async () => {
		const offline = () => refused(new TypeError("offline"));
		const { session, socket, snapshots, statuses, counts } = setup([
			offline(),
			offline(),
			Promise.resolve(bootstrap()),
		]);
		await settle();
		socket.fire({ type: "hello", channel: CHANNEL, seq: 1, resumed: true });
		await Bun.sleep(15);
		expect(statuses).toEqual([["updating", 0]]);
		await Bun.sleep(40);
		expect(counts().loadErrors).toBe(2);
		expect(snapshots.length).toBe(1);
		expect(statuses).toEqual([
			["updating", 0],
			["live", 1],
		]);
		session.stop();
	});
});
