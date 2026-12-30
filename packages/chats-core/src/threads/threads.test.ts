import { expect, test } from "bun:test";
import type { ChatState } from "../chat-state/chat-state.ts";
import {
	inThread,
	openingEvent,
	type Thread,
	threadDevId,
	threadDevs,
	threadIdOfMessage,
	threadStatus,
	threadsOf,
	threadView,
} from "./threads.ts";

const thread = (fields: Partial<Thread> = {}): Thread => ({
	id: "th1",
	chatId: "c1",
	title: "Checkout",
	taskId: null,
	automationId: "auto",
	automationRunId: "run-1",
	devId: "dev",
	createdBy: null,
	createdByDevId: null,
	lastActiveAt: "2026-10-10T09:00:00.000Z",
	createdAt: "2026-10-10T09:00:00.000Z",
	turns: [],
	questions: [],
	followed: false,
	unread: 0,
	mentions: 0,
	...fields,
});

const message = (id: string) => ({
	id,
	chatId: "c1",
	authorId: "me",
	text: id,
	at: "2026-10-10T09:00:00.000Z",
});

const event = {
	automationId: "auto",
	automationName: "Watch #support",
	source: "slack",
	title: "Checkout fails",
	url: null,
	at: "2026-10-10T09:00:00.000Z",
};

const state = (fields: Partial<ChatState> = {}): ChatState => ({
	meId: "me",
	members: {},
	devs: {},
	chats: [
		{
			id: "c1",
			title: "sol",
			kind: "direct",
			memberIds: ["me"],
			ownerIds: ["me"],
			devIds: ["dev"],
		},
	],
	messages: [message("main")],
	tasks: [],
	apps: [],
	threads: [thread()],
	...fields,
});

const running = { turnId: "t1", devId: "dev", status: "running" as const };
const queued = { turnId: "t2", devId: "dev", status: "queued" as const };

test("a question for the viewer or for anyone comes before what runs", () => {
	const status = (fields: Partial<Thread>) =>
		threadStatus({ meId: "me" }, thread(fields));
	const ask = (forUserId: string | null) => [{ id: "q", forUserId }];
	expect(status({ questions: ask("me"), turns: [running] })).toBe("needsYou");
	expect(status({ questions: ask(null) })).toBe("needsYou");
	expect(status({ questions: ask("other"), turns: [running] })).toBe("running");
	expect(status({ turns: [queued, running] })).toBe("running");
	expect(status({ turns: [queued] })).toBe("waiting");
	expect(status({})).toBe("done");
});

test("in a 1:1 its Dev answers in every thread, in a group only the thread's or the task's", () => {
	const dev = (id: string) => ({
		id,
		name: id,
		description: "",
		kind: "custom" as const,
		ownerId: "me",
		color: "#000",
	});
	const task = {
		id: "t1",
		chatId: "c1",
		title: "Call mum",
		description: "",
		assigneeId: null,
		status: "todo" as const,
		due: null,
		scheduledAt: null,
		remind: false,
		repeat: null,
		createdAt: "2026-10-10T09:00:00.000Z",
	};
	const answers = (
		kind: "direct" | "group",
		about: Partial<Thread>,
		assigneeDevId: string | null = null,
	) => {
		const base = state({ tasks: [{ ...task, assigneeDevId }] });
		const [chat] = base.chats;
		if (!chat) throw new Error("The state has no chat");
		return threadDevId(
			{
				...base,
				devs: { dev: dev("dev"), other: dev("other") },
				chats: [{ ...chat, kind, devIds: ["dev", "other"] }],
			},
			thread({ devId: null, ...about }),
		);
	};
	expect(answers("direct", { taskId: "t1" })).toBe("dev");
	expect(answers("direct", {})).toBe("dev");
	expect(answers("group", { taskId: "t1" })).toBeNull();
	expect(answers("group", { taskId: "t1" }, "other")).toBe("other");
	expect(answers("group", { devId: "other" })).toBe("other");
});

test("a thread is with the Devs at work in it, else the one that answers, else the last that wrote", () => {
	const dev = (id: string) => ({
		id,
		name: id,
		description: "",
		kind: "custom" as const,
		ownerId: "me",
		color: "#000",
	});
	const base = state({
		chats: [],
		devs: { dev: dev("dev"), other: dev("other") },
		threadMessages: {
			th1: {
				messages: [
					{ ...message("a"), authorId: null, authorDevId: "other" },
					message("b"),
				],
				older: { hasMore: false, loading: false },
			},
		},
	});
	const names = (fields: Partial<Thread>) =>
		threadDevs(base, thread(fields)).map(({ id }) => id);
	const atWork = [running, { ...queued, devId: "other" }, queued];
	expect(names({ turns: atWork })).toEqual(["dev", "other"]);
	expect(names({})).toEqual(["dev"]);
	expect(names({ devId: null })).toEqual(["other"]);
	expect(names({ devId: null, id: "th2" })).toEqual([]);
});

test("a chat's threads are the one used last first", () => {
	const threads = [
		thread({ id: "old" }),
		thread({ id: "new", lastActiveAt: "2026-10-10T10:00:00.000Z" }),
		thread({ id: "elsewhere", chatId: "c2" }),
	];
	expect(threadsOf(state({ threads }), "c1").map(({ id }) => id)).toEqual([
		"new",
		"old",
	]);
});

test("a change in a thread leaves the chat's own messages alone", () => {
	const before = state({
		threadMessages: {
			th1: { messages: [], older: { hasMore: false, loading: false } },
		},
	});
	const after = inThread(before, "th1", (view) => ({
		...view,
		messages: [...view.messages, message("said")],
	}));
	expect(after.messages).toBe(before.messages);
	expect(threadView(after, "th1").messages.map(({ id }) => id)).toEqual([
		"said",
	]);
});

test("a thread whose messages are not loaded takes none, so that none is shown without those before it", () => {
	const after = inThread(state(), "th1", (view) => ({
		...view,
		messages: [message("said")],
	}));
	expect(after.threadMessages).toBeUndefined();
	expect(after.messages.map(({ id }) => id)).toEqual(["main"]);
});

test("an event leads to its thread by what the server says, or by the run that opened it", () => {
	const opener = { ...message("e1"), automationRunId: "run-1", event };
	const later = {
		...message("e2"),
		automationRunId: "run-2",
		event: { ...event, threadId: "th1" },
	};
	const held = state({ messages: [opener, later] });
	expect(threadIdOfMessage(held, opener)).toBe("th1");
	expect(threadIdOfMessage(held, later)).toBe("th1");
	expect(threadIdOfMessage(held, { automationRunId: "run-3" })).toBeNull();
	expect(openingEvent(held, thread())).toBe(opener.event);
});
