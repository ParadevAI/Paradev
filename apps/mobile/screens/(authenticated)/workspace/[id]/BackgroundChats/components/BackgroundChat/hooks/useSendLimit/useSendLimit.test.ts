import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { cleanup, renderHook, waitFor } = await import("@testing-library/react");
const { useBackgroundChatsStore } = await import(
	"../../../../../stores/backgroundChatsStore"
);
const { useSendLimit } = await import("./useSendLimit");

afterEach(cleanup);
beforeEach(() =>
	useBackgroundChatsStore.setState(
		useBackgroundChatsStore.getInitialState(),
		true,
	),
);
const gaveUp = () => useBackgroundChatsStore.getState().gaveUp;

test("a chat gives up when it has waited the limit since its screen closed", async () => {
	renderHook(() =>
		useSendLimit({
			sessionId: "chat",
			leftAt: Date.now(),
			refused: false,
			limitMs: 20,
		}),
	);
	expect(gaveUp()).toEqual({});
	await waitFor(() => expect(gaveUp()).toEqual({ chat: "timeout" }));
});

test("a chat whose screen closed longer ago than the limit gives up at once", async () => {
	renderHook(() =>
		useSendLimit({
			sessionId: "chat",
			leftAt: Date.now() - 60_000,
			refused: false,
			limitMs: 1_000,
		}),
	);
	await waitFor(() => expect(gaveUp()).toEqual({ chat: "timeout" }));
});

test("a chat whose workspace cannot take prompts gives up without waiting", () => {
	renderHook(() =>
		useSendLimit({ sessionId: "chat", leftAt: Date.now(), refused: true }),
	);
	expect(gaveUp()).toEqual({ chat: "blocked" });
});

test("a chat that closes before the limit does not give up", async () => {
	const view = renderHook(() =>
		useSendLimit({
			sessionId: "chat",
			leftAt: Date.now(),
			refused: false,
			limitMs: 10,
		}),
	);
	view.unmount();
	await new Promise((resolve) => setTimeout(resolve, 30));
	expect(gaveUp()).toEqual({});
});
