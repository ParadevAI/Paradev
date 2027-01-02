import { beforeEach, expect, test } from "bun:test";
import {
	backgroundChats,
	useBackgroundChatsStore,
} from "./backgroundChatsStore";

beforeEach(() =>
	useBackgroundChatsStore.setState(
		useBackgroundChatsStore.getInitialState(),
		true,
	),
);

const store = () => useBackgroundChatsStore.getState();
const prompt = {
	commandId: "command",
	workspaceId: "workspace",
	content: [{ type: "text" as const, text: "waiting" }],
};
const chatsFor = (waiting: string[], withScreen: string[] = []) =>
	backgroundChats(
		Object.fromEntries(waiting.map((id) => [id, [prompt]])),
		store(),
		Object.fromEntries(withScreen.map((id) => [id, [prompt]])),
	);
const background = (waiting: string[]) =>
	chatsFor(waiting).map((chat) => chat.sessionId);

test("a chat with prompts waiting is sent for only after its last screen closes", () => {
	const closeFirst = store().show("chat");
	const closeSecond = store().show("chat");
	expect(background(["chat"])).toEqual([]);

	closeFirst();
	closeFirst();
	expect(background(["chat"])).toEqual([]);

	closeSecond();
	expect(chatsFor(["chat"])).toMatchObject([
		{ sessionId: "chat", workspaceId: "workspace" },
	]);
	expect(background([])).toEqual([]);
});

test("a screen that opens the chat again takes it back", () => {
	store().show("chat")();
	expect(background(["chat"])).toEqual(["chat"]);

	store().show("chat");
	expect(background(["chat"])).toEqual([]);
});

test("a chat no screen has shown is not sent for", () => {
	expect(background(["unknown"])).toEqual([]);
});

test("prompts the last run of the app saved are sent for from the new start", () => {
	expect(background(["saved"])).toEqual([]);
	store().restored(["saved"], []);
	expect(background(["saved"])).toEqual(["saved"]);
});

test("a chat the last run found blocked is not sent for after the new start, until a screen has shown it", () => {
	store().restored(["saved", "blocked"], ["blocked"]);
	expect(background(["saved", "blocked"])).toEqual(["saved"]);
	expect(store().gaveUp).toEqual({ blocked: "blocked" });

	store().show("blocked")();
	expect(background(["saved", "blocked"])).toEqual(["saved", "blocked"]);
});

test("a chat that only waited too long is given up as a timeout, and a blocked one stays blocked", () => {
	store().giveUp("slow", "timeout");
	store().giveUp("closed", "blocked");
	store().giveUp("closed", "timeout");
	expect(store().gaveUp).toEqual({ slow: "timeout", closed: "blocked" });
});

test("a chat is not sent for while a request of its closed screen is in flight", () => {
	store().show("chat")();
	expect(chatsFor(["chat"], ["chat"])).toEqual([]);
	expect(chatsFor(["chat"]).map((chat) => chat.sessionId)).toEqual(["chat"]);
});

test("a chat a screen has closed keeps the time it closed when the saved prompts come back", () => {
	store().show("chat")();
	const { leftAt } = store();
	store().restored(["chat"], []);
	expect(store().leftAt).toEqual(leftAt);
});

test("a refused prompt stops the sending until a screen has shown the chat again", () => {
	store().show("chat")();
	store().began("chat");
	store().ended("chat", "refused");
	expect(background(["chat"])).toEqual([]);

	store().show("chat")();
	expect(background(["chat"])).toEqual(["chat"]);
});

test("a box that did not answer is asked again, and each try without an answer is counted until one is taken", () => {
	store().show("chat")();
	for (const _try of [1, 2, 3]) {
		store().began("chat");
		store().ended("chat", "unreachable");
	}
	expect(store().recheckAt.chat).toBeNumber();
	expect(store().retries).toEqual({ chat: 3 });
	expect(background(["chat"])).toEqual(["chat"]);

	store().began("chat");
	store().ended("chat", "sent");
	expect(store().retries).toEqual({});
});

test("a chat found gone is tried once more, then given up", () => {
	store().show("chat")();
	store().began("chat");
	store().ended("chat", "gone");
	expect(store().recheckAt.chat).toBeNumber();
	expect(background(["chat"])).toEqual(["chat"]);

	store().began("chat");
	store().ended("chat", "gone");
	expect(background(["chat"])).toEqual([]);
});

test("a chat found gone that then takes a prompt is tried once more the next time it is gone", () => {
	store().show("chat")();
	for (const outcome of ["gone", "sent", "gone"] as const) {
		store().began("chat");
		store().ended("chat", outcome);
	}
	expect(background(["chat"])).toEqual(["chat"]);
});

test("the chat that replaces one keeps the time its screen closed", () => {
	store().show("old")();
	const { leftAt } = store();
	store().replace("old", "new");
	expect(chatsFor(["new"])).toEqual([
		{
			sessionId: "new",
			workspaceId: "workspace",
			leftAt: leftAt.old as number,
		},
	]);
});

test("a chat that replaces one a screen still shows stays with that screen until it closes", () => {
	const close = store().show("old");
	store().replace("old", "new");
	expect(background(["old", "new"])).toEqual([]);

	close();
	expect(background(["new"])).toEqual(["new"]);
});

test("replacing a chat no screen has shown changes nothing", () => {
	const before = store();
	store().replace("unknown", "new");
	expect(store()).toBe(before);
});

test("a chat that waited too long is sent for again when the app comes back to the front, and a blocked one is not", () => {
	store().show("slow")();
	store().show("closed")();
	store().giveUp("slow", "timeout");
	store().giveUp("closed", "blocked");
	useBackgroundChatsStore.setState({ leftAt: { slow: 1, closed: 1 } });

	store().resumed();

	expect(background(["slow", "closed"])).toEqual(["slow"]);
	expect(store().leftAt.slow).toBeGreaterThan(1);
});

test("a prompt the box took ends the wait for a new check", () => {
	store().show("chat")();
	store().began("chat");
	store().ended("chat", "unreachable");
	expect(store().recheckAt.chat).toBeNumber();

	store().began("chat");
	store().ended("chat", "sent");

	expect(store().recheckAt).toEqual({});
	expect(store().retries).toEqual({});
});

test("the answer to a request sent before sign-out changes nothing after it", () => {
	const close = store().show("chat");
	store().began("chat");

	store().reset();
	store().ended("chat", "refused");

	expect(store().gaveUp).toEqual({});
	expect(store().shownCount).toEqual({ chat: 1 });
	close();
});
