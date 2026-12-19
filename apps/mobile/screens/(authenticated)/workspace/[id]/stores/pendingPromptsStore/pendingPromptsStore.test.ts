import { beforeEach, expect, test } from "bun:test";
import { usePendingPromptsStore } from "./pendingPromptsStore";

const text = (value: string) => [{ type: "text" as const, text: value }];

beforeEach(() =>
	usePendingPromptsStore.setState(
		usePendingPromptsStore.getInitialState(),
		true,
	),
);

test("a resumed chat takes over the prompts pending on the chat it replaces", () => {
	const store = usePendingPromptsStore.getState();
	store.queue("old", text("first"));
	store.queue("old", text("second"));
	store.queue("new", text("already there"));

	store.move("old", "new");

	expect(usePendingPromptsStore.getState().bySession).toEqual({
		new: [text("already there"), text("first"), text("second")],
	});
});

test("removing a sent prompt keeps the ones still waiting", () => {
	const store = usePendingPromptsStore.getState();
	store.queue("s", text("first"));
	store.queue("s", text("second"));
	const [first, second] = usePendingPromptsStore.getState().bySession.s ?? [];
	if (!first || !second) throw new Error("prompts were not queued");

	store.remove("s", first);
	expect(usePendingPromptsStore.getState().bySession.s).toEqual([second]);

	store.remove("s", second);
	expect(usePendingPromptsStore.getState().bySession).toEqual({});
});
