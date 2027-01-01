import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import type { UserMessage } from "@superset/chat/protocol";
import { alerts, mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
mockNative({
	"@/lib/errors": { errorCopy: (error: Error) => error.message },
});
const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useMessageEditStore } = await import(
	"../../../../stores/messageEditStore"
);
const { useComposerEdit } = await import("./useComposerEdit");

const message = (id: string, text: string): UserMessage => ({
	id,
	kind: "user_message",
	startedAtMs: 1,
	content: [{ type: "text", text }],
});
const store = useMessageEditStore;
beforeEach(() => {
	alerts.length = 0;
	store.setState({ edits: {}, sending: {} });
});
afterEach(cleanup);

function render(onSave: () => Promise<string | null> = async () => null) {
	const calls: string[] = [];
	const composerRef = {
		current: {
			clear: () => calls.push("clear"),
			appendDraft: () => calls.push("append"),
			focus: () => calls.push("focus"),
			blur: () => calls.push("blur"),
		},
	};
	const view = renderHook(
		({ sessionId }: { sessionId: string }) =>
			useComposerEdit({ sessionId, composerRef, onSave }),
		{ initialProps: { sessionId: "a" } },
	);
	return { view, calls };
}
const start = (id = "u1", text = "fix teh typo") =>
	act(() => store.getState().start("a", message(id, text)));

test("an edit opens the composer, and cancel leaves it without touching the draft", () => {
	const { view, calls } = render();
	expect(view.result.current).toBeUndefined();
	start();
	expect(view.result.current?.edit.text).toBe("fix teh typo");
	expect(calls).toEqual(["focus"]);

	act(() => view.result.current?.onEditCancel());
	expect(view.result.current).toBeUndefined();
	expect(calls).toEqual(["focus", "blur"]);
});

test("an edit waits in its chat, with its text, while another chat is open", () => {
	const { view, calls } = render();
	start();
	const { edit, onEditChange } = view.result.current ?? {};
	act(() => onEditChange?.(edit?.id ?? "", "fix the typo"));

	view.rerender({ sessionId: "b" });
	expect(view.result.current).toBeUndefined();
	view.rerender({ sessionId: "a" });
	expect(view.result.current?.edit.text).toBe("fix the typo");
	expect(calls).toEqual(["focus"]);
});

test("editing another message replaces the open edit", () => {
	const { view } = render();
	start();
	const first = view.result.current?.edit.id;
	start("u2", "add a test");
	expect(view.result.current?.edit.text).toBe("add a test");
	expect(view.result.current?.edit.id).not.toBe(first);
});

test("a failed save says so and keeps the edit open", async () => {
	const { view, calls } = render(() => Promise.reject(new Error("refused")));
	start();
	await act(async () => view.result.current?.onEditSubmit("fix the typo"));
	expect(alerts).toEqual([["Couldn't edit the message", "refused"]]);
	expect(store.getState().edits.a?.text).toBe("fix the typo");
	expect(calls).toEqual(["focus"]);
});

test("a save that ends after the user left does not close the composer they use", async () => {
	let finish = (_: string) => {};
	const { view, calls } = render(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	start();
	view.result.current?.onEditSubmit("fix the typo");
	view.rerender({ sessionId: "b" });
	await act(async () => finish("new"));
	expect(calls).toEqual(["focus"]);
});
