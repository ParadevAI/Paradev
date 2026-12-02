import { afterEach, expect, test } from "bun:test";
import { usePendingPromptsStore } from "./pendingPromptsStore";

const text = (value: string) => [{ type: "text" as const, text: value }];

afterEach(() => usePendingPromptsStore.setState({ bySession: {} }));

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
