import { expect, mock, test } from "bun:test";
import { type ChatState, threadView } from "@superset/chats-core";
import { fromBootstrap } from "../from-api/from-api.ts";
import { ApiError } from "../http/http.ts";
import {
	apiMessage,
	apiThread,
	bootstrap,
} from "../test-fixtures/test-fixtures.ts";
import { createThreadTalks, newThreadId } from "./thread-talk.ts";

const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

function setup() {
	let state: ChatState = fromBootstrap(bootstrap({ threads: [] }));
	const sent: { threadId: string; text: string }[] = [];
	const startThread = mock(
		async (_chat: string, body: { text: string; clientId: string }) => ({
			thread: apiThread({ title: body.text }),
			message: apiMessage({ id: "s1", threadId: "th1", ...body }),
		}),
	);
	const onStarted = mock(() => {});
	const dispatchInMain = mock(() => {});
	const api = {
		startThread,
		inThread: (threadId: string) => ({
			sendMessage: async (
				_chat: string,
				body: { text: string; clientId: string },
			) => {
				sent.push({ threadId, text: body.text });
				return {
					message: apiMessage({ id: "s2", threadId, ...body }),
					task: null,
				};
			},
		}),
	};
	const talks = createThreadTalks({
		api: api as never,
		dispatchInMain,
		getState: () => state,
		update: (change) => {
			state = change(state);
		},
		subscribe: () => () => {},
		fail: () => {},
		notify: () => {},
		onStarted,
		sendRetryDelaysMs: [],
	});
	const texts = (threadId: string) =>
		threadView(state, threadId).messages.map(({ text }) => text);
	return {
		talks,
		startThread,
		dispatchInMain,
		onStarted,
		sent,
		texts,
		state: () => state,
	};
}

const send = (text: string) =>
	({ type: "send", chatId: "g-me", text }) as const;

test("the first message makes the thread, and one written meanwhile goes to it", async () => {
	const { talks, startThread, onStarted, sent, texts, state } = setup();
	const newId = newThreadId();
	const talk = talks.of("g-me", newId);
	talk.dispatch(send("Check the refunds"));
	talk.dispatch(send("Only this week's"));
	expect(texts(newId)).toEqual(["Check the refunds", "Only this week's"]);
	await settled();
	expect(startThread).toHaveBeenCalledTimes(1);
	expect(onStarted).toHaveBeenCalledWith(newId, "th1");
	expect(sent).toEqual([{ threadId: "th1", text: "Only this week's" }]);
	expect(texts("th1")).toEqual(["Check the refunds", "Only this week's"]);
	expect(state().threadMessages?.[newId]).toBeUndefined();
	expect(talks.of("g-me", "th1")).toBe(talk);
});

test("a thread that could not start keeps its message to send again", async () => {
	const { talks, startThread, texts, state } = setup();
	startThread.mockRejectedValueOnce(new ApiError(500, "error", "down"));
	const newId = newThreadId();
	const talk = talks.of("g-me", newId);
	talk.dispatch(send("Check the refunds"));
	await settled();
	const [failed] = threadView(state(), newId).messages;
	expect(failed?.upload?.error).toBeString();
	talk.dispatch({ type: "retry-send", messageId: failed?.id ?? "" });
	await settled();
	expect(texts("th1")).toEqual(["Check the refunds"]);
	expect(startThread.mock.calls[0]?.[1].clientId).toBe(
		startThread.mock.calls[1]?.[1].clientId ?? "",
	);
});

test("a /task goes to the main conversation, from a new thread and from one that is there", async () => {
	const { talks, startThread, dispatchInMain, sent, texts } = setup();
	const newId = newThreadId();
	for (const id of [newId, "th1"])
		talks.of("g-me", id).dispatch(send("/task Pay rent"));
	await settled();
	expect(dispatchInMain.mock.calls as unknown[]).toEqual([
		[send("/task Pay rent")],
		[send("/task Pay rent")],
	]);
	expect(startThread).not.toHaveBeenCalled();
	expect(sent).toEqual([]);
	expect([...texts(newId), ...texts("th1")]).toEqual([]);
});
