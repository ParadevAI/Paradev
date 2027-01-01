import { expect, test } from "bun:test";
import type { ChatState } from "../chat-state/chat-state.ts";
import type { Message } from "../model/model.ts";
import {
	lastThreadEvent,
	messagesAndThreadEvents,
	withThreadEvents,
} from "./thread-events.ts";

const at = (minute: number) =>
	`2026-10-10T09:${String(minute).padStart(2, "0")}:00.000Z`;
const said = (id: string, minute: number, chatId = "c1"): Message => ({
	id,
	chatId,
	authorId: "me",
	text: id,
	at: at(minute),
});
const event = (id: string, minute: number, chatId = "c1"): Message => ({
	...said(id, minute, chatId),
	authorId: null,
	authorDevId: "dev",
	threadId: "th1",
	automationRunId: `run-${id}`,
});
const state = (fields: Partial<ChatState> = {}): ChatState => ({
	meId: "me",
	members: {},
	devs: {},
	chats: [],
	messages: [said("m1", 1), said("m2", 5)],
	tasks: [],
	apps: [],
	...fields,
});

test("a chat's messages and its threads' events are one list by time, each once", () => {
	const held = withThreadEvents(
		state({ messages: [said("m1", 1), event("e0", 2), said("m2", 5)] }),
		[event("e2", 6), event("e0", 2), event("e1", 3), event("other", 4, "c2")],
	);
	const list = messagesAndThreadEvents(held, "c1");
	expect(list.map(({ id }) => id)).toEqual(["m1", "e0", "e1", "m2", "e2"]);
	expect(held.messages).toHaveLength(3);
});

test("a later copy of an event replaces the one held", () => {
	const once = withThreadEvents(state(), [event("e1", 3)]);
	const twice = withThreadEvents(once, [
		{ ...event("e1", 3), eventStatus: "did" },
	]);
	expect(twice.threadEvents).toMatchObject([{ id: "e1", eventStatus: "did" }]);
});

test("a thread's last event is its newest, else the one of its run in the chat", () => {
	const thread = {
		id: "th1",
		chatId: "c1",
		title: "Checkout",
		taskId: null,
		automationId: "auto",
		automationRunId: "run-old",
		devId: "dev",
		createdBy: null,
		createdByDevId: null,
		lastActiveAt: at(1),
		createdAt: at(1),
		turns: [],
		questions: [],
		followed: false,
		unread: 0,
		mentions: 0,
	};
	const old = state({ messages: [event("old", 1)] });
	expect(lastThreadEvent(old, thread)?.id).toBe("old");
	const held = withThreadEvents(old, [event("e2", 4), event("e1", 3)]);
	expect(lastThreadEvent(held, thread)?.id).toBe("e2");
});
