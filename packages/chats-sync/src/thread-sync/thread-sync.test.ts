import { expect, mock, test } from "bun:test";
import { type ChatState, findThread, threadView } from "@superset/chats-core";
import type { ApiThread, RealtimeEvent } from "../api-types/api-types.ts";
import { applyEvent } from "../apply-event/apply-event.ts";
import { fromBootstrap } from "../from-api/from-api.ts";
import {
	apiMessage,
	apiTask,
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
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

function setup(threads: ApiThread[], api: Partial<ThreadsApi> = {}) {
	let state: ChatState = fromBootstrap(bootstrap({ threads }));
	const markThreadRead = mock(async () => {});
	const sync = createThreadSync({
		api: {
			threads: async () => ({ threads: [], hasMore: false }),
			thread: async () => apiThread(),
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
		update: (change) => {
			state = change(state);
		},
		onThread: () => {},
		refreshDelayMs: 0,
		readDelayMs: 0,
	});
	const hear = (event: RealtimeEvent) => {
		state = applyEvent(state, event);
		sync.signal({ type: "event", event, at: 0 });
	};
	return { sync, hear, markThreadRead, state: () => state };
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

test("a message asks the server what now waits and what is unread", async () => {
	const { hear, state } = setup([apiThread()], {
		thread: async () =>
			apiThread({
				unread: 1,
				turns: [{ turnId: "t", devId: "m-me", status: "queued" }],
			}),
	});
	hear(said("m9", "2026-10-10T09:30:00.000Z"));
	await settled();
	expect(findThread(state(), "th1")).toMatchObject({
		unread: 1,
		turns: [{ status: "queued" }],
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

test("a task's thread is looked for no further back than when the task was made", async () => {
	const ages = ["2026-10-10T08:00:00.000Z", "2026-10-09T08:00:00.000Z"];
	const threads = mock(async () => ({
		threads: [apiThread({ id: `t${ages.length}`, lastActiveAt: ages.shift() })],
		hasMore: true,
	}));
	const { sync } = setup([apiThread()], { threads });
	const task = { ...apiTask(), chatId: "g-me" };
	expect(
		await sync.findOfTask({ ...task, createdAt: "2026-10-09T12:00:00.000Z" }),
	).toBeNull();
	expect(threads).toHaveBeenCalledTimes(2);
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
