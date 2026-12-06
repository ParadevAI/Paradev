import { afterEach, expect, mock, test } from "bun:test";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useCloudLaunchHold } from "./useCloudLaunchHold";

afterEach(cleanup);

const notYetMade = { session: null, cursor: null, live: false };
const base = {
	launching: true,
	stored: notYetMade,
	sessionId: "asked-for",
	binding: undefined,
	onLaunchMoved: () => {},
};
const tick = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

test("holds while the box has no such chat yet, and gives up after the timeout until the chat appears", async () => {
	const { result, rerender } = renderHook(
		(stored: object | undefined) =>
			useCloudLaunchHold({ ...base, stored, timeoutMs: 0 }),
		{ initialProps: undefined as object | undefined },
	);
	await tick();
	expect(result.current).toEqual({ awaiting: false, expired: false });
	rerender(notYetMade);
	await tick();
	expect(result.current).toEqual({ awaiting: true, expired: true });
	rerender({ session: { id: "asked-for" }, live: true });
	expect(result.current).toEqual({ awaiting: false, expired: false });
});

test("a pane that is not holding a launch never awaits, so it recovers as any chat does", () => {
	const { result } = renderHook(() =>
		useCloudLaunchHold({ ...base, launching: false }),
	);
	expect(result.current.awaiting).toBe(false);
});

test("follows the chat the box made under another id, so the pane does not wait for one that never comes", () => {
	const onLaunchMoved = mock((_id: string) => {});
	renderHook(() =>
		useCloudLaunchHold({
			...base,
			binding: { chatSessionId: "box-minted" },
			onLaunchMoved,
		}),
	);
	expect(onLaunchMoved).toHaveBeenCalledWith("box-minted");
});

test("becomes the terminal the box fell back to, instead of a chat that never starts", () => {
	const onLaunchedInTerminal = mock(() => {});
	const onLaunchMoved = mock((_id: string) => {});
	renderHook(() =>
		useCloudLaunchHold({
			...base,
			binding: { chatSessionId: null },
			onLaunchedInTerminal,
			onLaunchMoved,
		}),
	);
	expect(onLaunchedInTerminal).toHaveBeenCalledTimes(1);
	expect(onLaunchMoved).not.toHaveBeenCalled();
});

test("leaves a pane alone once its chat is on the box", () => {
	const onLaunchMoved = mock((_id: string) => {});
	renderHook(() =>
		useCloudLaunchHold({
			...base,
			stored: { session: { id: "asked-for" } },
			binding: { chatSessionId: "other" },
			onLaunchMoved,
		}),
	);
	expect(onLaunchMoved).not.toHaveBeenCalled();
});
