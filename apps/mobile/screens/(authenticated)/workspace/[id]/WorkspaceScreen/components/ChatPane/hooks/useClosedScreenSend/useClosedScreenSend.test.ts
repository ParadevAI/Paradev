import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { act, cleanup, renderHook } = await import("@testing-library/react");
const { usePendingPromptsStore } = await import(
	"../../../../../stores/pendingPromptsStore"
);
const { useClosedScreenSend } = await import("./useClosedScreenSend");

const prompt = (value: string) => ({
	commandId: value,
	content: [{ type: "text" as const, text: value }],
});
const state = () => usePendingPromptsStore.getState();
const sender = {};

afterEach(cleanup);
beforeEach(() =>
	usePendingPromptsStore.setState(
		usePendingPromptsStore.getInitialState(),
		true,
	),
);

test("a screen waits for the request the closed screen left in flight, until the box takes it", () => {
	state().hold("chat", "workspace", prompt("in flight"));
	const { result } = renderHook(() => useClosedScreenSend("chat", sender));
	expect(result.current).toBe(true);

	act(() => state().release("in flight"));

	expect(result.current).toBe(false);
});

test("a screen waits no more when the closed screen's request failed and came back to the queue", () => {
	state().hold("chat", "workspace", prompt("in flight"));
	const { result } = renderHook(() => useClosedScreenSend("chat", sender));

	act(() => state().queueFirst("chat", "workspace", [prompt("in flight")]));

	expect(result.current).toBe(false);
});

test("a screen does not wait for the prompts it takes itself", () => {
	const { result } = renderHook(() => useClosedScreenSend("chat", sender));

	act(() => state().hold("chat", "workspace", prompt("typed now")));

	expect(result.current).toBe(false);
});

test("a chat resumed under a new id waits for the request its old connection left in flight", () => {
	const { result, rerender } = renderHook(
		({ sessionId, sender }) => useClosedScreenSend(sessionId, sender),
		{ initialProps: { sessionId: "old", sender: {} } },
	);
	act(() => {
		state().hold("old", "workspace", prompt("in flight"));
		state().hold("old", "workspace", prompt("waiting"));
	});
	expect(result.current).toBe(false);

	act(() => state().move("old", "new"));
	rerender({ sessionId: "new", sender: {} });
	act(() => state().queueFirst("new", "workspace", [prompt("waiting")]));
	expect(result.current).toBe(true);

	act(() => state().release("in flight"));
	expect(result.current).toBe(false);
});
