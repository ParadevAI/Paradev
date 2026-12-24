import { expect, mock, test } from "bun:test";
import { type ChatState, findThread, threadView } from "@superset/chats-core";
import type { ApiThread, RealtimeEvent } from "../api-types/api-types.ts";
import { applyEvent } from "../apply-event/apply-event.ts";
import { fromBootstrap } from "../from-api/from-api.ts";
import { ApiError } from "../http/http.ts";
import { mergeRefresh } from "../optimistic/optimistic.ts";
import {
	apiMessage,
	apiThread,
	bootstrap,
} from "../test-fixtures/test-fixtures.ts";
import { createThreadSync, type ThreadsApi } from "./thread-sync.ts";

const said = (id: string, at: string): RealtimeEvent => ({
	type: "thread.event",
	groupId: "g-me",
	threadId: "th1",
	event: {
		type: "message.created",
		message: apiMessage({ id, at, threadId: "th1", authorId: "u2" }),
		task: null,
	},
});
const ME_ID = "11111111-1111-4111-8111-111111111111";
const mentionOfMe = (id: string, at: string) =>
	apiMessage({
		id,
		at,
		threadId: "th1",
		authorId: "u2",
		text: `<@user:${ME_ID}> look`,
	});
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

function setup(threads: ApiThread[], api: Partial<ThreadsApi> = {}) {
	let state: ChatState = fromBootstrap(bootstrap({ threads }));
	const update = (change: (state: ChatState) => ChatState) => {
		state = change(state);
	};
	const markThreadRead = mock(async () => {});
	const sync = createThreadSync({
		api: {
			threads: async () => ({ threads: [], hasMore: false }),
			thread: async () => apiThread(),
			threadOfTask: async () => apiThread(),
			threadMessages: async () => ({
				messages: [apiMessage({ id: "first", threadId: "th1" })],
				apps: [],
				tasks: [],
				hasOlder: false,
			}),
			markThreadRead,
			...api,
		},
		getState: () => state,
		update,
		onThread: () => {},
		refreshDelayMs: 0,
		readDelayMs: 0,
	});
	const hear = (event: RealtimeEvent) => {
		state = applyEvent(state, event);
		sync.signal({ type: "event", event, at: 0 });
	};
	return { sync, hear, update, markThreadRead, state: () => state };
}

test("a message that comes while a thread loads is not lost", async () => {
	const { sync, hear, state } = setup([apiThread()]);
	const open = sync.open("th1");
	hear(said("meanwhile", "2026-10-10T09:30:00.000Z"));
	await open;
	expect(threadView(state(), "th1").messages.map(({ id }) => id)).toEqual([
		"first",
		"meanwhile",
	]);
	sync.stop();
});

test("something said in a thread the app does not hold brings the thread", async () => {
	const { hear, state } = setup([], {
		thread: async () => apiThread({ followed: true, unread: 1 }),
	});
	hear(said("m9", "2026-10-10T09:30:00.000Z"));
	await settled();
	expect(findThread(state(), "th1")).toMatchObject({ unread: 1 });
});

test("a thread whose events keep coming is listed at once, each of its mentions counted once", async () => {
	const mention = (id: string, at: string): RealtimeEvent => ({
		type: "thread.event",
		groupId: "g-me",
		threadId: "th1",
		event: {
			type: "message.created",
			message: mentionOfMe(id, at),
			task: null,
		},
	});
	let answer = apiThread();
	const { sync, hear, update, state } = setup([], {
		thread: async () => answer,
	});
	update((current) => ({ ...current, meId: ME_ID }));
	const first = sync.look("th1");
	hear(mention("m9", "2026-10-10T09:30:00.000Z"));
	await first;
	expect(findThread(state(), "th1")).toMatchObject({ unread: 1, mentions: 1 });
	answer = apiThread({
		lastActiveAt: "2026-10-10T09:30:00.000Z",
		unread: 1,
		mentions: 1,
	});
	const second = sync.look("th1");
	hear(mention("m10", "2026-10-10T09:31:00.000Z"));
	await second;
	expect(findThread(state(), "th1")).toMatchObject({ unread: 2, mentions: 2 });
	sync.stop();
});

test("a person follows a thread that a Dev starts for them, even when their read of it comes first", async () => {
	const { hear, state } = setup([], {
		thread: async () => apiThread({ followed: true }),
	});
	hear({
		type: "thread.read",
		read: {
			groupId: "g-me",
			threadId: "th1",
			messageId: "first",
			messageAt: "2026-10-10T09:10:00.000Z",
		},
	});
	hear({
		type: "thread.created",
		thread: apiThread(),
		message: apiMessage({
			id: "first",
			threadId: "th1",
			authorId: null,
			authorDevId: "m-me",
		}),
	});
	await settled();
	hear(said("answer", "2026-10-10T09:30:00.000Z"));
	expect(findThread(state(), "th1")).toMatchObject({
		followed: true,
		unread: 1,
	});
});

test("the pages of threads go back from the last page, not from a thread opened by itself", async () => {
	const asked: unknown[] = [];
	const { sync, state } = setup([apiThread()], {
		thread: async (id) =>
			apiThread({ id, lastActiveAt: "2026-01-01T00:00:00.000Z" }),
		threads: async (_chat, page) => {
			asked.push(page.before);
			return { threads: [], hasMore: false };
		},
	});
	await sync.open("very-old");
	await sync.loadMore("g-me");
	expect(asked).toEqual([{ at: "2026-10-10T09:10:00.000Z", id: "th1" }]);
	expect(state().olderThreads?.["g-me"]?.hasMore).toBe(false);
});

test("a page that fails says so and can be asked for again", async () => {
	let fails = true;
	const { sync, state } = setup([apiThread()], {
		threads: async () => {
			if (fails) throw new Error("offline");
			return { threads: [apiThread({ id: "th0" })], hasMore: false };
		},
	});
	await expect(sync.loadMore("g-me")).rejects.toThrow("offline");
	expect(state().olderThreads?.["g-me"]).toMatchObject({
		failed: true,
		hasMore: true,
		loading: false,
	});
	fails = false;
	await sync.loadMore("g-me");
	expect(state().threads?.map(({ id }) => id)).toEqual(["th1", "th0"]);
});

test("a task's thread is asked for once, and is no page of the list", async () => {
	const threadOfTask = mock(async () => apiThread({ id: "old", taskId: "t1" }));
	const { sync, state } = setup([apiThread()], { threadOfTask });
	const before = state().olderThreads;
	const task = { id: "t1", chatId: "g-me" };
	expect(await sync.openOfTask(task)).toBe("old");
	expect(await sync.openOfTask(task)).toBe("old");
	expect(threadOfTask.mock.calls as unknown[]).toEqual([["g-me", "t1"]]);
	expect(findThread(state(), "old")).toBeDefined();
	expect(state().olderThreads).toBe(before);
});

test("a thread keeps its unread count until its messages are there", async () => {
	const loaded = Promise.withResolvers<ApiThread>();
	const { sync, markThreadRead, state } = setup([apiThread({ unread: 2 })], {
		thread: () => loaded.promise,
	});
	const open = sync.open("th1");
	sync.view({ threadIds: ["th1"], active: true });
	await settled();
	expect(findThread(state(), "th1")).toMatchObject({ unread: 2 });
	loaded.resolve(apiThread({ unread: 2 }));
	await open;
	sync.changed();
	await settled();
	expect(findThread(state(), "th1")).toMatchObject({ unread: 0 });
	expect(markThreadRead).toHaveBeenCalledTimes(1);
	sync.stop();
});

test("an answer from before the server knew of a read does not bring the count back", async () => {
	const loaded = Promise.withResolvers<ApiThread>();
	const confirmed = Promise.withResolvers<void>();
	const unread = apiThread({ followed: true, unread: 1 });
	let answer: ApiThread | Promise<ApiThread> = loaded.promise;
	const { sync, hear, update, state } = setup([], {
		thread: async () => answer,
		markThreadRead: () => confirmed.promise,
	});
	update((current) => ({ ...current, meId: ME_ID }));
	const message = mentionOfMe("first", "2026-10-10T09:10:00.000Z");
	hear({ type: "thread.created", thread: apiThread(), message });
	const count = () => findThread(state(), "th1")?.unread;
	expect(count()).toBe(1);

	const open = sync.open("th1");
	sync.view({ threadIds: ["th1"], active: true });
	await settled();
	expect(count()).toBe(0);
	loaded.resolve(unread);
	await open;
	expect(count()).toBe(0);
	answer = unread;
	await sync.look("th1");
	expect(count()).toBe(0);

	confirmed.resolve();
	await settled();
	await sync.look("th1");
	expect(count()).toBe(1);
	sync.stop();
});

test("a thread on screen is marked read once for each newest message", async () => {
	const { sync, hear, markThreadRead } = setup([apiThread({ unread: 3 })]);
	await sync.open("th1");
	sync.view({ threadIds: ["th1"], active: false });
	await settled();
	expect(markThreadRead).not.toHaveBeenCalled();
	sync.view({ threadIds: ["th1"], active: true });
	await settled();
	sync.changed();
	await settled();
	hear(said("m9", "2026-10-10T09:30:00.000Z"));
	sync.changed();
	await settled();
	expect(markThreadRead.mock.calls as unknown[]).toEqual([
		["th1", "first"],
		["th1", "m9"],
	]);
	sync.stop();
});

const day = (n: number) =>
	new Date(Date.UTC(2026, 9, 1) + n * 86_400_000).toISOString();
const chain = (from: number, to: number) =>
	Array.from({ length: to - from + 1 }, (_, n) =>
		apiThread({ id: `t${from + n}`, lastActiveAt: day(from + n) }),
	);

/** A server with `all` threads, which gives the latest 3 in a bootstrap and 3 in a page. */
function paged(start: ApiThread[]) {
	let all = start;
	const latest = () =>
		[...all].sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt));
	const fresh = () => bootstrap({ threads: latest().slice(0, 3) });
	const client = setup(latest().slice(0, 3), {
		threads: async (_chat, { before }) => {
			const older = latest().filter(
				({ lastActiveAt }) => !before || lastActiveAt < before.at,
			);
			return { threads: older.slice(0, 3), hasMore: older.length > 3 };
		},
	});
	client.update((state) => ({
		...state,
		olderThreads: {
			"g-me": {
				...state.olderThreads?.["g-me"],
				hasMore: true,
				loading: false,
			},
		},
	}));
	return {
		...client,
		refresh: (next: ApiThread[]) => {
			all = next;
			client.update((state) => {
				const { olderThreads, ...rest } = fromBootstrap(fresh());
				return mergeRefresh(
					state,
					{
						...rest,
						olderThreads: {
							"g-me": {
								...olderThreads?.["g-me"],
								hasMore: true,
								loading: false,
							},
						},
					},
					new Set(),
				);
			});
		},
		scroll: async () => {
			for (
				let n = 0;
				n < 9 && client.state().olderThreads?.["g-me"]?.hasMore;
				n++
			)
				await client.sync.loadMore("g-me");
		},
	};
}

test("threads that came while the app was away are all in the list after it pages back", async () => {
	const { refresh, scroll, state } = paged(chain(1, 5));
	await scroll();
	expect(state().threads).toHaveLength(5);
	refresh([...chain(1, 5), ...chain(10, 20)]);
	await scroll();
	expect(state().threads).toHaveLength(16);
});

test("a page that a bootstrap overtakes does not move the place to page on from", async () => {
	const { sync, refresh, scroll, state } = paged(chain(1, 9));
	const page = sync.loadMore("g-me");
	refresh([...chain(1, 9), ...chain(20, 30)]);
	expect(state().olderThreads?.["g-me"]).toMatchObject({ loading: true });
	await page;
	expect(state().olderThreads?.["g-me"]).toMatchObject({
		loading: false,
		before: { id: "t28" },
	});
	await scroll();
	expect(state().threads).toHaveLength(20);
});

test("a page brings the newer copy of a thread that is held", async () => {
	const { sync, state } = setup([apiThread()], {
		thread: async () => apiThread({ id: "old", lastActiveAt: day(-9) }),
		threads: async () => ({
			threads: [apiThread({ id: "old", lastActiveAt: day(-2), unread: 2 })],
			hasMore: false,
		}),
	});
	await sync.look("old");
	await sync.loadMore("g-me");
	expect(findThread(state(), "old")).toMatchObject({ unread: 2 });
});

test("a thread that the server does not have any more leaves the list", async () => {
	const { sync, state } = setup([apiThread()], {
		thread: async () => {
			throw new ApiError(404, "NOT_FOUND", "gone");
		},
	});
	await expect(sync.open("th1")).rejects.toThrow("gone");
	expect(state().threads).toEqual([]);
});

const bootstrapped = { type: "bootstrapped" as const, devs: [] };

test("the server counts again what this client cannot count", async () => {
	const { sync, hear, state } = setup(
		[apiThread({ followed: true, unread: 5 })],
		{ thread: async () => apiThread({ followed: true, unread: 3 }) },
	);
	const unread = () => findThread(state(), "th1")?.unread;
	hear({
		type: "thread.read",
		read: {
			groupId: "g-me",
			threadId: "th1",
			messageId: "m0",
			messageAt: "2026-10-10T08:00:00.000Z",
		},
	});
	expect(unread()).toBe(5);
	await settled();
	expect(unread()).toBe(3);

	hear(said("m9", "2026-10-10T09:30:00.000Z"));
	expect(unread()).toBe(4);
	sync.signal({ ...bootstrapped, requestedAt: 1 });
	await settled();
	expect(unread()).toBe(4);
	hear(said("m10", "2026-10-10T09:31:00.000Z"));
	sync.signal({ ...bootstrapped, requestedAt: 0 });
	await settled();
	expect(unread()).toBe(3);

	hear(said("m11", "2026-10-10T09:32:00.000Z"));
	hear({
		type: "thread.event",
		groupId: "g-me",
		threadId: "th1",
		event: { type: "message.deleted", groupId: "g-me", messageId: "m11" },
	});
	await settled();
	expect(unread()).toBe(3);
});
