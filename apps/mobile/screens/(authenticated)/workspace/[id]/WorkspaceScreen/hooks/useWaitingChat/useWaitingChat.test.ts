import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

beforeAll(registerDom);
afterAll(unregisterDom);
const { cleanup, renderHook } = await import("@testing-library/react");
const { useWaitingChat } = await import("./useWaitingChat");

afterEach(cleanup);

const unlisted = {
	cloud: true,
	hostKnown: true,
	sessionsUnknown: false,
	activeIsChat: false,
	launching: false,
	tabKind: null,
	pending: false,
	chatClosed: false,
	ended: false,
	sessionId: "chat-a" as string | null,
};

test("a chat's live view mounts to send, stays up through a hold, and leaves when the chat ends", () => {
	const view = renderHook((props: typeof unlisted) => useWaitingChat(props), {
		initialProps: unlisted,
	});
	expect(view.result.current.waiting).toBe(false);

	view.rerender({ ...unlisted, pending: true });
	expect(view.result.current.waiting).toBe(true);

	view.rerender(unlisted);
	expect(view.result.current.waiting).toBe(true);

	view.rerender({ ...unlisted, chatClosed: true });
	expect(view.result.current).toEqual({ waiting: true, holdsPrompts: true });

	view.rerender({ ...unlisted, ended: true });
	expect(view.result.current.waiting).toBe(false);

	view.rerender({ ...unlisted, sessionId: "chat-b" });
	expect(view.result.current.waiting).toBe(false);
});
