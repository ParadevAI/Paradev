import { expect, test } from "bun:test";
import {
	type ChatState,
	findThread,
	threadTitle,
	threadView,
} from "@superset/chats-core";
import type { RealtimeEvent } from "../api-types/api-types.ts";
import { fromBootstrap, toThread } from "../from-api/from-api.ts";
import {
	EMPTY_LIVE,
	liveTurnsReducer,
	threadTurns,
} from "../live-turns/live-turns.ts";
import { mergeRefresh } from "../optimistic/optimistic.ts";
import { stateCacheText, stateFromCache } from "../state-cache/state-cache.ts";
import {
	apiMessage,
	apiQuestion,
	apiThread,
	bootstrap,
} from "../test-fixtures/test-fixtures.ts";
import { withThreadPage } from "../thread-sync/thread-sync.ts";
import { applyEvent } from "./apply-event.ts";

const inside = (event: RealtimeEvent): RealtimeEvent => ({
	type: "thread.event",
	groupId: "g-me",
	threadId: "th1",
	event,
});
const said = (id: string, fields = {}) =>
	inside({
		type: "message.created",
		message: apiMessage({
			id,
			threadId: "th1",
			at: "2026-10-10T09:20:00.000Z",
			...fields,
		}),
		task: null,
	});
const turn = { devId: "m-me", groupId: "g-me", turnId: "turn-1" };
const withThreads = () => fromBootstrap(bootstrap({ threads: [apiThread()] }));
const opened = () =>
	withThreadPage(withThreads(), toThread(apiThread()), {
		messages: [apiMessage({ id: "first", threadId: "th1" })],
		apps: [],
		tasks: [],
		hasOlder: false,
	});

test("what happens in a thread changes the thread and not the chat", () => {
	const before = opened();
	const after = [
		said("m9"),
		inside({ type: "turn.started", ...turn }),
		inside({
			type: "question.asked",
			message: apiMessage({ id: "ask", question: apiQuestion() }),
		}),
	].reduce(applyEvent, before);
	expect(after.messages).toBe(before.messages);
	expect(threadView(after, "th1").messages.map(({ id }) => id)).toContain("m9");
	expect(findThread(after, "th1")).toMatchObject({
		lastActiveAt: "2026-10-10T09:20:00.000Z",
		turns: [{ turnId: "turn-1", status: "running" }],
		questions: [{ id: "q1", forUserId: "u1" }],
	});
	const settled = [
		inside({
			type: "question.answered",
			groupId: "g-me",
			question: apiQuestion({ status: "answered" }),
		}),
		inside({ type: "turn.ended", ...turn }),
	].reduce(applyEvent, after);
	expect(findThread(settled, "th1")).toMatchObject({
		turns: [],
		questions: [],
	});
});

test("a question needs someone until they answer it or write in the thread, also past its time", () => {
	const question = (id: string, forUserId: string | null, fields = {}) =>
		apiQuestion({ id, forUserId, ...fields });
	const asked = ["u1", "u2", null].map((forUserId, index) =>
		inside({
			type: "question.asked",
			message: apiMessage({
				id: `ask-${index}`,
				at: "2026-10-10T09:15:00.000Z",
				authorId: null,
				authorDevId: "m-me",
				question: question(`q-${index}`, forUserId),
			}),
		}),
	);
	const expired = inside({
		type: "question.closed",
		groupId: "g-me",
		question: question("q-0", "u1", { status: "expired" }),
	});
	const waiting = [...asked, expired].reduce(applyEvent, opened());
	const left = (state: typeof waiting) =>
		findThread(state, "th1")?.questions.map(({ id }) => id);
	expect(left(waiting)).toEqual(["q-0", "q-1", "q-2"]);
	const byDev = { authorId: null, authorDevId: "m-me" };
	expect(left(applyEvent(waiting, said("m8", byDev)))).toHaveLength(3);
	const late = { at: "2026-10-10T09:12:00.000Z" };
	expect(left(applyEvent(waiting, said("m7", late)))).toHaveLength(3);
	const written = applyEvent(waiting, said("m9", { authorId: "u1" }));
	expect(left(written)).toEqual(["q-1"]);
	const card = threadView(written, "th1").messages.find(
		({ id }) => id === "ask-2",
	);
	expect(card?.question?.status).toBe("open");
});

test("an app whose server has no threads ignores their events", () => {
	const state = fromBootstrap(bootstrap());
	expect(applyEvent(state, said("m9"))).toBe(state);
	expect(
		applyEvent(state, {
			type: "thread.created",
			thread: apiThread(),
			message: apiMessage({ threadId: "th1" }),
		}),
	).toBe(state);
});

test("a task's thread opens empty, unread by nobody, and goes with its task", () => {
	const opened = applyEvent(withThreads(), {
		type: "thread.created",
		thread: apiThread({ id: "th-task", taskId: "t1", title: null }),
		message: null,
	});
	expect(findThread(opened, "th-task")).toMatchObject({
		followed: false,
		unread: 0,
	});
	expect(opened.threadMessages?.["th-task"]).toMatchObject({
		messages: [],
		stale: true,
	});
	const gone = applyEvent(opened, {
		type: "task.deleted",
		groupId: "g-me",
		taskId: "t1",
	});
	expect(findThread(gone, "th-task")).toBeUndefined();
	expect(gone.threadMessages?.["th-task"]).toBeUndefined();
});

test("a turn in a thread waits, then runs, and is one turn", () => {
	const queued = applyEvent(opened(), inside({ type: "turn.queued", ...turn }));
	expect(findThread(queued, "th1")?.turns).toEqual([
		{ turnId: "turn-1", devId: "m-me", status: "queued" },
	]);
	const running = [
		inside({ type: "turn.started", ...turn }),
		inside({ type: "turn.queued", ...turn }),
	].reduce(applyEvent, queued);
	expect(findThread(running, "th1")?.turns).toEqual([
		{ turnId: "turn-1", devId: "m-me", status: "running" },
	]);
});

test("a message is unread once, for those who follow the thread", () => {
	const unread = (followed: boolean) => {
		const state = fromBootstrap(
			bootstrap({ threads: [apiThread({ followed })] }),
		);
		return [said("m9", { authorId: "u2" }), said("m9", { authorId: "u2" })]
			.reduce(applyEvent, state)
			.threads?.map((thread) => thread.unread);
	};
	expect(unread(true)).toEqual([1]);
	expect(unread(false)).toEqual([0]);
	const mine = applyEvent(
		fromBootstrap(bootstrap({ threads: [apiThread({ followed: true })] })),
		said("m9", { authorId: "u1" }),
	);
	expect(findThread(mine, "th1")?.unread).toBe(0);
});

test("a mention is unread also for those who do not follow the thread, until they read it", () => {
	const me = "11111111-1111-4111-8111-111111111111";
	const start = { ...withThreads(), meId: me };
	const mention = said("m9", { authorId: "u2", text: `<@user:${me}> look` });
	const thread = (state: ChatState) => findThread(state, "th1");
	const named = [mention, mention].reduce(applyEvent, start);
	expect(thread(named)).toMatchObject({ unread: 1, mentions: 1 });

	const upTo = (messageAt: string) => ({
		groupId: "g-me",
		threadId: "th1",
		messageId: "m9",
		messageAt,
	});
	const follows: RealtimeEvent = {
		type: "thread.followed",
		read: upTo("2026-10-10T09:19:59.999Z"),
	};
	for (const events of [
		[mention, follows],
		[follows, mention],
	])
		expect(thread(events.reduce(applyEvent, start))).toMatchObject({
			followed: true,
			unread: 1,
			mentions: 1,
		});
	const read = applyEvent(named, {
		type: "thread.read",
		read: upTo("2026-10-10T09:20:00.000Z"),
	});
	expect(thread(read)).toMatchObject({ unread: 0, mentions: 0 });
});

test("a note in a followed thread is not unread, as in the main conversation", () => {
	const followed = fromBootstrap(
		bootstrap({ threads: [apiThread({ followed: true })] }),
	);
	const note = said("m9", { authorId: null, authorDevId: null });
	expect(findThread(applyEvent(followed, note), "th1")?.unread).toBe(0);
});

test("a new thread shows its first message, and the thread its reader follows from then on", () => {
	const created = applyEvent(fromBootstrap(bootstrap({ threads: [] })), {
		type: "thread.created",
		thread: apiThread(),
		message: apiMessage({ id: "first", threadId: "th1" }),
	});
	expect(created.threadMessages?.th1).toMatchObject({
		stale: true,
		messages: [{ id: "first" }],
	});
	const read = applyEvent(created, {
		type: "thread.read",
		read: {
			groupId: "g-me",
			threadId: "th1",
			messageId: "first",
			messageAt: "2026-10-10T09:10:00.000Z",
		},
	});
	expect(findThread(read, "th1")).toMatchObject({ followed: true, unread: 0 });
});

test("a thread takes its new name, and has none when nothing names it", () => {
	const renamed = (title: string) =>
		applyEvent(withThreads(), {
			type: "thread.renamed",
			groupId: "g-me",
			threadId: "th1",
			title,
		});
	const name = (state: ReturnType<typeof renamed>) =>
		state.threads?.map((thread) => threadTitle(state, thread));
	expect(name(renamed("Checkout"))).toEqual(["Checkout"]);
	expect(name(renamed(""))).toEqual([null]);
});

test("the writer follows a new thread, even when their read of it came first", () => {
	const read: RealtimeEvent = {
		type: "thread.read",
		read: {
			groupId: "g-me",
			threadId: "th1",
			messageId: "first",
			messageAt: "2026-10-10T09:10:00.000Z",
		},
	};
	const createdBy = (authorId: string): RealtimeEvent => ({
		type: "thread.created",
		thread: apiThread(),
		message: apiMessage({ id: "first", threadId: "th1", authorId }),
	});
	const start = fromBootstrap(bootstrap({ threads: [] }));
	const mine = [read, createdBy("u1")].reduce(applyEvent, start);
	expect(findThread(mine, "th1")).toMatchObject({ followed: true, unread: 0 });
	const theirs = applyEvent(start, createdBy("u2"));
	expect(findThread(theirs, "th1")?.followed).toBe(false);
});

test("a Dev at work in a thread does not show as working in the chat", () => {
	const live = liveTurnsReducer(EMPTY_LIVE, {
		type: "event",
		event: inside({ type: "turn.started", ...turn }),
		at: 1,
	});
	expect(live.active).toEqual([]);
	expect(threadTurns(live, "th1").active).toMatchObject([
		{ turnId: "turn-1", phase: "running" },
	]);
	const over = liveTurnsReducer(live, {
		type: "event",
		event: inside({ type: "turn.ended", ...turn }),
		at: 2,
	});
	expect(over.threads).toEqual({});
});

test("a message that a task's turn takes leaves the Dev at work on the task", () => {
	const events = [
		inside({ type: "turn.started", ...turn }),
		inside({ type: "turn.queued", ...turn, turnId: "turn-2" }),
		inside({ type: "turn.ended", ...turn, turnId: "turn-2" }),
	];
	const live = events.reduce(
		(next, event) => liveTurnsReducer(next, { type: "event", event, at: 1 }),
		EMPTY_LIVE,
	);
	const state = events.reduce(applyEvent, withThreads());
	expect(threadTurns(live, "th1").active).toMatchObject([
		{ turnId: "turn-1", phase: "running" },
	]);
	expect(findThread(state, "th1")?.turns).toMatchObject([
		{ turnId: "turn-1", status: "running" },
	]);
});

test("a bootstrap brings back the turns that run in threads and ends those that are over", () => {
	const bootstrapped = (turns: ReturnType<typeof apiThread>["turns"]) => ({
		type: "bootstrapped" as const,
		devs: [],
		runningTurns: [],
		threads: [apiThread({ turns })],
		requestedAt: 5,
	});
	const live = liveTurnsReducer(
		EMPTY_LIVE,
		bootstrapped([
			{ turnId: "turn-1", devId: "m-me", status: "running" },
			{ turnId: "turn-2", devId: "m-me", status: "queued" },
		]),
	);
	expect(threadTurns(live, "th1").active.map(({ turnId }) => turnId)).toEqual([
		"turn-1",
	]);
	expect(liveTurnsReducer(live, bootstrapped([])).threads).toEqual({});
	expect(
		liveTurnsReducer(live, { ...bootstrapped([]), threads: [] }).threads,
	).toEqual({});
});

test("a new bootstrap keeps older threads and marks the messages held as stale", () => {
	const local = {
		...opened(),
		threads: [
			...(opened().threads ?? []),
			toThread(
				apiThread({ id: "older", lastActiveAt: "2026-10-01T09:00:00.000Z" }),
			),
			toThread(
				apiThread({ id: "deleted", lastActiveAt: "2026-10-10T11:00:00.000Z" }),
			),
		],
	};
	const merged = mergeRefresh(local, withThreads(), new Set());
	expect(merged.threads?.map(({ id }) => id)).toEqual(["th1", "older"]);
	expect(merged.threadMessages?.th1).toMatchObject({
		stale: true,
		messages: [{ id: "first" }],
	});
	const heard = mergeRefresh(
		local,
		withThreads(),
		new Set(),
		new Set(["deleted"]),
	);
	expect(findThread(heard, "deleted")).toBeDefined();
});

test("an old thread with an open question does not hide the threads between it and the latest", () => {
	const day = (n: number) =>
		new Date(Date.UTC(2026, 9, 10) - n * 86_400_000).toISOString();
	const latest = Array.from({ length: 30 }, (_, n) =>
		apiThread({ id: `latest-${n}`, lastActiveAt: day(n) }),
	);
	const fresh = fromBootstrap(
		bootstrap({
			threads: [
				...latest,
				apiThread({
					id: "asks",
					lastActiveAt: day(90),
					questions: [{ id: "q1", forUserId: null }],
				}),
			],
		}),
	);
	expect(fresh.olderThreads?.["g-me"]?.before?.id).toBe("latest-29");
	const paged = toThread(
		apiThread({
			id: "between",
			lastActiveAt: day(50),
			turns: [{ turnId: "turn-1", devId: "m-me", status: "running" }],
		}),
	);
	const merged = mergeRefresh(
		{ ...fresh, threads: [...(fresh.threads ?? []), paged] },
		fresh,
		new Set(),
	);
	expect(findThread(merged, "between")).toMatchObject({ turns: [] });
});

test("the cache an app starts from holds no threads", () => {
	const cached = stateFromCache(stateCacheText(opened()));
	expect(cached?.chats).toHaveLength(2);
	expect(cached?.threads).toBeUndefined();
	expect(cached?.threadMessages).toBeUndefined();
});
