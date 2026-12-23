import { expect, test } from "bun:test";
import { type ChatState, readTarget, unreadCounts } from "@superset/chats-core";
import type { RealtimeEvent } from "../api-types/api-types.ts";
import { fromBootstrap } from "../from-api/from-api.ts";
import {
	keepOlderMessages,
	withOlderPage,
} from "../message-history/message-history.ts";
import { stateCacheText } from "../state-cache/state-cache.ts";
import {
	apiMessage,
	apiThread,
	bootstrap,
} from "../test-fixtures/test-fixtures.ts";
import { applyEvent } from "./apply-event.ts";

const at = (minute: number) =>
	`2026-10-10T09:${String(minute).padStart(2, "0")}:00.000Z`;
const apiEvent = (
	id: string,
	minute: number,
	fields: Partial<ReturnType<typeof apiMessage>> = {},
) =>
	apiMessage({
		id,
		at: at(minute),
		authorId: null,
		authorDevId: "m-me",
		threadId: "th1",
		automationRunId: `run-${id}`,
		event: {
			automationId: "auto",
			automationName: "Watch #support",
			source: "slack",
			title: id,
			url: null,
			at: at(minute),
		},
		...fields,
	});
const main = apiMessage({ id: "m5", at: at(5) });
const loaded = (fields: Partial<Parameters<typeof bootstrap>[0]> = {}) =>
	fromBootstrap(
		bootstrap({
			messages: [main],
			threads: [apiThread()],
			threadEvents: [apiEvent("e6", 6)],
			groupsWithOlderMessages: ["g-me"],
			...fields,
		}),
	);
const ids = (state: ChatState) => state.threadEvents?.map(({ id }) => id);
const inThread = (
	event: Extract<RealtimeEvent, { type: "thread.event" }>["event"],
): RealtimeEvent => ({
	type: "thread.event",
	groupId: "g-me",
	threadId: "th1",
	event,
});

test("events of threads are held apart: never unread, never what the chat is read up to", () => {
	const state = applyEvent(
		loaded(),
		inThread({
			type: "message.created",
			message: apiEvent("e7", 7),
			task: null,
		}),
	);
	expect(ids(state)).toEqual(["e6", "e7"]);
	expect(state.messages.map(({ id }) => id)).toEqual(["m5"]);
	expect(unreadCounts(state).get("g-me")).toBe(0);
	expect(readTarget(state, "g-me")?.id).toBe("m5");
	expect(JSON.parse(stateCacheText(state)).state).not.toHaveProperty(
		"threadEvents",
	);
});

test("a live event comes with its new thread, gets its outcome, and goes when deleted", () => {
	const opened: RealtimeEvent = {
		type: "thread.created",
		thread: apiThread({ id: "th2" }),
		message: apiEvent("e8", 8, { threadId: undefined }),
	};
	const twice = [opened, opened].reduce(applyEvent, loaded());
	expect(ids(twice)).toEqual(["e6", "e8"]);
	expect(twice.threadEvents?.[1]?.threadId).toBe("th2");
	const handled = applyEvent(
		twice,
		inThread({
			type: "message.updated",
			message: apiEvent("e6", 6, { eventStatus: "did" }),
		}),
	);
	expect(handled.threadEvents?.[0]?.eventStatus).toBe("did");
	const gone = applyEvent(
		handled,
		inThread({ type: "message.deleted", groupId: "g-me", messageId: "e6" }),
	);
	expect(ids(gone)).toEqual(["e8"]);
});

test("what a Dev says in a thread is no event, nor is one from before the loaded messages", () => {
	const state = loaded();
	const reply = apiMessage({ id: "reply", threadId: "th1", at: at(9) });
	const next = [
		inThread({ type: "message.created", message: reply, task: null }),
		inThread({ type: "message.updated", message: apiEvent("e1", 1) }),
	].reduce(applyEvent, state);
	expect(ids(next)).toEqual(["e6"]);
});

test("a page of older messages brings its events, and both stay over a reconnect", () => {
	const paged = withOlderPage(
		loaded(),
		"g-me",
		"m5",
		{
			messages: [apiMessage({ id: "m1", at: at(1) })],
			threadEvents: [apiEvent("e2", 2), apiEvent("e6", 6)],
			apps: [],
			tasks: [],
		},
		50,
	);
	expect(ids(paged)).toEqual(["e2", "e6"]);
	const again = keepOlderMessages(
		paged,
		loaded({ threadEvents: [apiEvent("e6", 6), apiEvent("e7", 7)] }),
	);
	expect(ids(again)).toEqual(["e2", "e6", "e7"]);
});

test("where threads are off, a page's events of threads are left out", () => {
	const off = loaded({ threads: undefined, threadEvents: undefined });
	const page = {
		messages: [apiMessage({ id: "m1", at: at(1) })],
		threadEvents: [apiEvent("e2", 2)],
		apps: [],
		tasks: [],
	};
	expect(ids(withOlderPage(off, "g-me", "m5", page, 50))).toBeUndefined();
});
