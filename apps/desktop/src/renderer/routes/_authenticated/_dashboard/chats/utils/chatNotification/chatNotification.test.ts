import { expect, test } from "bun:test";
import type { ChatState } from "@superset/chats-core";
import type { RealtimeEvent } from "@superset/chats-sync";
import { chatNotification, placeOfReplyTarget } from "./chatNotification";

const state = {
	meId: "me",
	members: { me: { id: "me", name: "Me" }, ana: { id: "ana", name: "Ana" } },
	devs: { d1: { id: "d1", name: "Scout" } },
	chats: [
		{
			id: "g1",
			title: "Launch",
			kind: "group",
			memberIds: ["me", "ana"],
			ownerIds: ["me"],
			devIds: ["d1"],
		},
	],
	messages: [],
	tasks: [],
	apps: [],
} as unknown as ChatState;

const message = (fields: Record<string, unknown>) => ({
	id: "m1",
	groupId: "g1",
	authorId: null,
	authorDevId: null,
	text: "ship **it**",
	taskId: null,
	...fields,
});

const created = (fields: Record<string, unknown>, task: unknown = null) =>
	({
		type: "message.created",
		message: message(fields),
		task,
	}) as unknown as RealtimeEvent;

const away = { openChatId: null, focused: true };

const ME = "11111111-1111-4111-8111-111111111111";
const inThread = (
	thread: { followed: boolean; automationRunId: string | null } | null,
	event: RealtimeEvent,
) =>
	chatNotification(
		{
			...state,
			meId: ME,
			threads: thread ? [{ id: "th1", chatId: "g1", ...thread }] : [],
		} as unknown as ChatState,
		{ type: "thread.event", groupId: "g1", threadId: "th1", event },
		away,
	);

test("a thread notifies those who follow it, and a trigger's only those it mentions", () => {
	const plain = created({ authorId: "ana" });
	const mention = created({ authorDevId: "d1", text: `<@user:${ME}> look` });
	const followed = { followed: true, automationRunId: null };
	const trigger = { followed: true, automationRunId: "r1" };
	expect(inThread(followed, plain)).toMatchObject({
		clickPath: "/chats/g1?thread=th1",
		groupId: "chat:g1:th1",
	});
	expect(inThread({ ...followed, followed: false }, plain)).toBeNull();
	expect(inThread(trigger, plain)).toBeNull();
	expect(inThread(trigger, mention)).toMatchObject({ title: "Scout" });
	expect(inThread(null, mention)).not.toBeNull();
	expect(inThread(followed, created({ authorId: ME }))).toBeNull();
	expect(placeOfReplyTarget("chat:g1:th1")).toEqual({
		chatId: "g1",
		threadId: "th1",
	});
});

test("a thread that starts with a mention notifies", () => {
	const started = (text: string) =>
		({
			type: "thread.created",
			thread: { id: "th1", groupId: "g1" },
			message: message({ authorId: "ana", text }),
		}) as unknown as RealtimeEvent;
	const mine = { ...state, meId: ME };
	expect(chatNotification(mine, started("hello"), away)).toBeNull();
	expect(
		chatNotification(mine, started(`<@user:${ME}> hello`), away),
	).toMatchObject({ clickPath: "/chats/g1?thread=th1" });
});

test("a teammate's message notifies with the group as its subtitle and a reply box", () => {
	expect(chatNotification(state, created({ authorId: "ana" }), away)).toEqual({
		title: "Ana",
		subtitle: "Launch",
		body: "ship it",
		clickPath: "/chats/g1?thread=main",
		id: "m1",
		groupId: "chat:g1",
		replyTarget: "chat:g1",
	});
	expect(placeOfReplyTarget("chat:g1")).toEqual({
		chatId: "g1",
		threadId: null,
	});
	expect(placeOfReplyTarget("channel:c1")).toBeNull();
});

test("your own message and a note do not notify", () => {
	expect(chatNotification(state, created({ authorId: "me" }), away)).toBeNull();
	expect(chatNotification(state, created({}), away)).toBeNull();
});

test("an automation's event message does not notify", () => {
	expect(
		chatNotification(
			state,
			created({
				authorDevId: "d1",
				event: { source: "github", title: "PR #482 opened" },
			}),
			away,
		),
	).toBeNull();
});

test("the chat on screen stays quiet only while the window has focus", () => {
	const event = created({ authorId: "ana" });
	expect(
		chatNotification(state, event, { openChatId: "g1", focused: true }),
	).toBeNull();
	expect(
		chatNotification(state, event, { openChatId: "g1", focused: false }),
	).not.toBeNull();
});

test("a Dev's question and a task card notify as one line", () => {
	const asked = {
		type: "question.asked",
		message: message({
			authorDevId: "d1",
			text: "Which day?",
			question: { title: "Which day?" },
		}),
	} as unknown as RealtimeEvent;
	expect(chatNotification(state, asked, away)).toMatchObject({
		title: "Scout",
		body: "Asks: Which day?",
	});
	expect(
		chatNotification(
			state,
			created({ authorId: "ana", taskId: "t1" }, { title: "Pay rent" }),
			away,
		),
	).toMatchObject({ body: "Task: Pay rent" });
});
