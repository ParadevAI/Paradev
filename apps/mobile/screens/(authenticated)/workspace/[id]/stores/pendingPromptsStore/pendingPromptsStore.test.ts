import { beforeEach, expect, test } from "bun:test";
import { usePendingPromptsStore } from "./pendingPromptsStore";

const prompt = (value: string) => ({
	commandId: value,
	workspaceId: "workspace",
	content: [{ type: "text" as const, text: value }],
});
const state = () => usePendingPromptsStore.getState();
const queued = (sessionId: string) =>
	state().bySession[sessionId]?.map((entry) => entry.commandId);
const held = (sessionId: string) =>
	state().withScreen[sessionId]?.map((entry) => entry.commandId);

beforeEach(() =>
	usePendingPromptsStore.setState(
		usePendingPromptsStore.getInitialState(),
		true,
	),
);

test("a resumed chat takes over the prompts pending on the chat it replaces", () => {
	state().queue("old", prompt("first"));
	state().queue("old", prompt("second"));
	state().queue("new", prompt("already there"));

	state().move("old", "new");

	expect(queued("old")).toBeUndefined();
	expect(queued("new")).toEqual(["already there", "first", "second"]);
});

test("removing a sent prompt keeps the ones still waiting", () => {
	const first = prompt("first");
	state().queue("s", first);
	state().queue("s", prompt("second"));

	state().remove("s", first.content);
	expect(queued("s")).toEqual(["second"]);

	state().removeAll("s", [state().bySession.s?.[0]?.content ?? []]);
	expect(state().bySession).toEqual({});
});

test("removing the prompts a screen sent keeps one queued after it read them", () => {
	state().queue("s", prompt("first"));
	const sent = (state().bySession.s ?? []).map((entry) => entry.content);
	state().queue("s", prompt("typed later"));

	state().removeAll("s", sent);

	expect(queued("s")).toEqual(["typed later"]);
});

test("a prompt a screen holds is kept once, and leaves when the box takes it", () => {
	const waiting = prompt("from-queue");
	state().queue("s", waiting);

	state().hold("s", "workspace", waiting);
	state().hold("s", "workspace", prompt("from-queue"));
	state().hold("s", "workspace", prompt("typed-now"));

	expect(held("s")).toEqual(["from-queue", "typed-now"]);
	state().release("from-queue");
	state().release("typed-now");
	expect(state().withScreen).toEqual({});
});

test("prompts a screen gives back go ahead of the ones queued after them, and the screen holds them no more", () => {
	state().hold("s", "workspace", prompt("first"));
	state().queue("s", prompt("typed later"));

	state().queueFirst("s", "workspace", [prompt("first")]);

	expect(queued("s")).toEqual(["first", "typed later"]);
	expect(held("s")).toBeUndefined();
});

test("a prompt given back that the screen was not seen to hold goes ahead of the ones queued", () => {
	state().queue("s", prompt("typed later"));

	state().queueFirst("s", "workspace", [prompt("not held")]);

	expect(queued("s")).toEqual(["not held", "typed later"]);
	expect(state().bySession.s?.[0]?.workspaceId).toBe("workspace");
});

test("prompts given back one failed request at a time keep the order the screen took them in", () => {
	for (const value of ["one", "two", "three"])
		state().hold("s", "workspace", prompt(value));
	state().queue("s", prompt("typed later"));

	state().queueFirst("s", "workspace", [prompt("three")]);
	state().queueFirst("s", "workspace", [prompt("one")]);
	state().queueFirst("s", "workspace", [prompt("two")]);

	expect(queued("s")).toEqual(["one", "two", "three", "typed later"]);
});

test("a resumed chat takes the prompts a screen holds too, so they are given back to it", () => {
	state().hold("old", "workspace", prompt("in flight"));
	state().queue("old", prompt("waiting"));

	state().move("old", "new");
	state().queueFirst("new", "workspace", [prompt("in flight")]);

	expect(held("old")).toBeUndefined();
	expect(queued("new")).toEqual(["in flight", "waiting"]);
});

test("a cleared chat keeps no prompt, also not one a screen holds", () => {
	state().queue("s", prompt("waiting"));
	state().hold("s", "workspace", prompt("in flight"));

	state().clear("s");

	expect(state().bySession).toEqual({});
	expect(state().withScreen).toEqual({});
});

test("after sign-out a screen that closes does not put its prompts back, and the next user queues as usual", () => {
	state().begin("user");
	state().hold("s", "workspace", prompt("in flight"));

	state().reset();
	state().queueFirst("s", "workspace", [prompt("in flight")]);
	state().hold("s", "workspace", prompt("late"));
	state().queue("s", prompt("late too"));

	expect(state().bySession).toEqual({});
	expect(state().withScreen).toEqual({});

	state().begin("next user");
	state().queue("s", prompt("theirs"));
	expect(queued("s")).toEqual(["theirs"]);
});

test("a prompt the box took leaves the queue of the chat it moved to", () => {
	state().queue("old", prompt("sent"));
	state().queue("old", prompt("next"));
	state().move("old", "new");

	state().removeSent("sent");

	expect(queued("new")).toEqual(["next"]);
});

test("a new start of the app puts back the prompts that waited and the ones a screen had", () => {
	state().begin("user");
	state().queue("s", prompt("queued since the start"));

	state().restore(
		{
			ownerId: "user",
			bySession: { s: [prompt("waiting")] },
			withScreen: { s: [prompt("on-screen")] },
		},
		"user",
	);

	expect(queued("s")).toEqual([
		"on-screen",
		"waiting",
		"queued since the start",
	]);
	expect(state().ownerId).toBe("user");
});

test("a prompt given back before the app closed stays ahead of the one still in flight then", () => {
	state().begin("user");

	state().restore(
		{
			ownerId: "user",
			bySession: { s: [{ ...prompt("given back"), heldOrder: 1 }] },
			withScreen: { s: [{ ...prompt("in flight"), heldOrder: 2 }] },
		},
		"user",
	);
	state().hold("s", "workspace", prompt("typed now"));

	expect(queued("s")).toEqual(["given back", "in flight"]);
	expect(state().withScreen.s?.[0]?.heldOrder).toBe(3);
});

test("another user gets neither the saved prompts nor the ones still in the app", () => {
	state().begin("first");
	state().queue("s", prompt("left in the app"));
	state().hold("s", "workspace", prompt("on a screen"));

	state().begin("second");
	state().restore(
		{ ownerId: "first", bySession: { s: [prompt("saved")] } },
		"second",
	);

	expect(state().bySession).toEqual({});
	expect(state().withScreen).toEqual({});
	expect(state().ownerId).toBe("second");
});

test("a terminal does not take the prompts an earlier run of the app saved, only the ones typed since", () => {
	state().begin("user");
	state().restore(
		{ ownerId: "user", bySession: { tab: [prompt("old")] } },
		"user",
	);
	state().queue("tab", prompt("typed now"));

	state().clearFromLastRun("tab");

	expect(queued("tab")).toEqual(["typed now"]);
});
