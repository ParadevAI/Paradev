import { afterEach, expect, mock, test } from "bun:test";
import type { SyncSignal } from "@superset/chats-sync";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useOpenThread } = await import("./useOpenThread");

afterEach(cleanup);

const held = (stale?: true) => ({
	threadMessages: {
		t1: {
			messages: [],
			older: { hasMore: false, loading: false },
			...(stale ? { stale } : {}),
		},
	},
});

function setup(open: (threadId: string) => Promise<void>) {
	let signal: (signal: SyncSignal) => void = () => {};
	const subscribe = (listener: (signal: SyncSignal) => void) => {
		signal = listener;
		return () => {};
	};
	const view = renderHook(
		({ state }: { state: ReturnType<typeof held> | null }) =>
			useOpenThread({ state, threadId: "t1", open, subscribe }),
		{ initialProps: { state: null as ReturnType<typeof held> | null } },
	);
	return { view, signal: (value: SyncSignal) => act(() => signal(value)) };
}

test("a thread loads when it opens, and again when the app may have missed messages", async () => {
	const open = mock(async () => {});
	const { view } = setup(open);
	expect(view.result.current.status).toBe("loading");
	view.rerender({ state: held() });
	expect(view.result.current.status).toBe("ready");
	expect(open).toHaveBeenCalledTimes(1);
	view.rerender({ state: held(true) });
	expect(view.result.current.status).toBe("ready");
	expect(open).toHaveBeenCalledTimes(2);
});

test("a thread that did not load says so until someone tries again or the app is back in step", async () => {
	const open = mock(() => Promise.reject(new Error("offline")));
	const { view, signal } = setup(open);
	await act(async () => {});
	expect(view.result.current.status).toBe("error");
	await act(async () => view.result.current.retry());
	expect(open).toHaveBeenCalledTimes(2);
	signal({ type: "bootstrapped" } as SyncSignal);
	await act(async () => {});
	expect(open).toHaveBeenCalledTimes(3);
});
