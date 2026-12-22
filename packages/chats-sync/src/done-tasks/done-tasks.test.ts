import { describe, expect, test } from "bun:test";
import { ALL_DONE_TASKS, type ChatState } from "@superset/chats-core";
import type {
	ApiDoneTaskPage,
	ApiTask,
	Bootstrap,
	RealtimeEvent,
} from "../api-types/api-types.ts";
import { applyEvent } from "../apply-event/apply-event.ts";
import { fromBootstrap } from "../from-api/from-api.ts";
import { sendOptimistic } from "../optimistic/optimistic.ts";
import { syncStoreReducer } from "../sync-store/sync-store.ts";
import {
	apiTask,
	bootstrap,
	smallBootstrap,
} from "../test-fixtures/test-fixtures.ts";
import { createDoneTaskLists, DONE_TASKS_PAGE_SIZE } from "./done-tasks.ts";

const at = (minute: number) =>
	new Date(Date.UTC(2026, 9, 10, 9, minute)).toISOString();
/** My 1:1's task `n`, done at minute `n`. */
const done = (n: number, overrides: Partial<ApiTask> = {}) =>
	apiTask({ id: `d${n}`, status: "done", completedAt: at(n), ...overrides });
const page = (tasks: ApiTask[], hasMore = false): ApiDoneTaskPage => {
	const last = tasks.at(-1);
	return {
		tasks,
		nextCursor:
			hasMore && last ? { at: last.completedAt ?? "", id: last.id } : null,
	};
};
const small = (overrides: Partial<Bootstrap> = {}) =>
	fromBootstrap(smallBootstrap(overrides));

function lists(start: ChatState) {
	let state = start;
	const asked: unknown[] = [];
	const answers: {
		resolve: (page: ApiDoneTaskPage) => void;
		reject: (error: unknown) => void;
	}[] = [];
	const doneTasks = createDoneTaskLists({
		api: {
			doneTasks: (chatId, cursor, limit) => {
				asked.push([chatId, cursor, limit]);
				return new Promise((resolve, reject) =>
					answers.push({ resolve, reject }),
				);
			},
		},
		getState: () => state,
		update: (change) => {
			state = change(state);
		},
		retryDelaysMs: [],
	});
	return {
		asked,
		state: () => state,
		start: (listId: string) => {
			const loading = doneTasks.loadMore(listId);
			const answer = answers.at(-1);
			return async (outcome: ApiDoneTaskPage | Error) => {
				if (outcome instanceof Error) answer?.reject(outcome);
				else answer?.resolve(outcome);
				await loading;
			};
		},
		hear: (event: RealtimeEvent) => {
			state = applyEvent(state, event);
			doneTasks.heard({ type: "event", event, at: 0 });
		},
		refresh: (data: Partial<Bootstrap>) => {
			state = syncStoreReducer(state, {
				type: "refresh",
				fresh: small(data),
				confirmedClientIds: new Set(),
			}) as ChatState;
		},
	};
}
const ids = (state: ChatState) => state.tasks.map((t) => t.id).sort();

test("pages through a chat's done tasks, and stops after the last one", async () => {
	const { asked, start, state } = lists(small());
	await start("g-me")(page([done(9), done(8)], true));
	expect(ids(state())).toEqual(["d8", "d9", "t1"]);
	expect(state().doneTasks?.lists["g-me"]?.next).toEqual({
		at: at(8),
		id: "d8",
	});
	await start("g-me")(page([done(7)]));
	await start("g-me")(page([]));
	expect(ids(state())).toEqual(["d7", "d8", "d9", "t1"]);
	expect(asked).toEqual([
		["g-me", null, DONE_TASKS_PAGE_SIZE],
		["g-me", { at: at(8), id: "d8" }, DONE_TASKS_PAGE_SIZE],
	]);
});

test("the list of every chat's done tasks pages on its own", async () => {
	const { asked, start, state } = lists(small());
	await start("g-me")(page([done(9)]));
	await start(ALL_DONE_TASKS)(page([done(10, { groupId: "g-trip" }), done(9)]));
	expect(asked.at(-1)).toEqual([null, null, DONE_TASKS_PAGE_SIZE]);
	expect(ids(state())).toEqual(["d10", "d9", "t1"]);
});

test("a server that sent the done tasks at the start is not asked", async () => {
	const { asked, start } = lists(fromBootstrap(bootstrap()));
	await start("g-me")(page([]));
	expect(asked).toEqual([]);
});

test("a failed page can be asked for again", async () => {
	const { asked, start, state } = lists(small());
	await start("g-me")(new Error("offline"));
	expect(state().doneTasks?.lists["g-me"]?.status).toBe("failed");
	await start("g-me")(page([done(9)]));
	expect(asked).toHaveLength(2);
	expect(ids(state())).toEqual(["d9", "t1"]);
});

test("a page older than what was heard meanwhile does not undo it", async () => {
	const { start, hear, state } = lists(small());
	const answer = start("g-me");
	hear({ type: "task.deleted", groupId: "g-me", taskId: "d9" });
	hear({ type: "task.updated", task: done(8, { status: "todo" }) });
	await answer(page([done(9), done(8)]));
	expect(state().tasks.map((t) => [t.id, t.status])).toEqual([
		["t1", "todo"],
		["d8", "todo"],
	]);
});

describe("after a reconnect", () => {
	test("the done tasks held stay until the list is fetched again, which drops the deleted ones", async () => {
		const { start, refresh, state } = lists(small());
		await start("g-me")(page([done(9), done(8), done(7), done(1)]));
		refresh({ tasks: [] });
		expect(state().doneTasks?.lists).toEqual({});
		expect(ids(state())).toEqual(["d1", "d7", "d8", "d9", "t1"]);

		await start("g-me")(
			page([done(9, { title: "Renamed" }), done(7), done(6)], true),
		);
		expect(ids(state())).toEqual(["d1", "d6", "d7", "d9", "t1"]);
		expect(state().tasks.find((t) => t.id === "d9")?.title).toBe("Renamed");
		await start("g-me")(page([done(5)]));
		expect(ids(state())).toEqual(["d5", "d6", "d7", "d9"]);
	});

	test("a task done meanwhile shows as done, one reopened as the server has it, and a left chat's are gone", async () => {
		const { start, refresh, state } = lists(small());
		await start(ALL_DONE_TASKS)(
			page([done(9), done(8, { groupId: "g-trip" })]),
		);
		refresh({
			tasks: [done(9, { status: "todo", completedAt: null })],
			groups: bootstrap().groups.filter((g) => g.id !== "g-trip"),
		});
		expect(state().tasks.map((t) => [t.id, t.status])).toEqual([
			["d9", "todo"],
			["t1", "done"],
		]);
	});

	test("a page asked for before it is dropped", async () => {
		const { start, refresh, state } = lists(small());
		const answer = start("g-me");
		refresh({});
		await answer(page([done(9)]));
		expect(ids(state())).toEqual(["t1"]);
		expect(state().doneTasks?.lists).toEqual({});
	});

	test("a task still being sent stays as it is", () => {
		const sent = lists(
			sendOptimistic(small(), {
				chatId: "g-me",
				text: "/task water the plants",
				clientId: "local-1",
				now: new Date(at(30)),
			}),
		);
		sent.refresh({});
		expect(
			sent
				.state()
				.tasks.filter((t) => t.title === "water the plants")
				.map((t) => t.status),
		).toEqual(["todo"]);
	});
});
