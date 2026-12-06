import { afterEach, expect, mock, test } from "bun:test";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useCloudLaunchHold } from "./useCloudLaunchHold";

afterEach(cleanup);

const base = {
	launching: true,
	stored: null,
	sessionId: "asked-for",
	binding: undefined,
	recheck: () => {},
	onSessionCreated: () => {},
};

test("gives up once the box answered without the chat, so the pane never holds forever", async () => {
	const { result, rerender } = renderHook(
		(stored: object | null | undefined) =>
			useCloudLaunchHold({ ...base, stored, timeoutMs: 0 }),
		{ initialProps: undefined as object | null | undefined },
	);
	await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
	expect(result.current.expired).toBe(false);
	rerender(null);
	await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
	expect(result.current.expired).toBe(true);
	rerender({ live: true });
	expect(result.current.expired).toBe(false);
});

test("follows the chat the box made under another id, so the pane does not wait for one that never comes", () => {
	const onSessionCreated = mock((_id: string) => {});
	renderHook(() =>
		useCloudLaunchHold({
			...base,
			binding: { chatSessionId: "box-minted" },
			onSessionCreated,
		}),
	);
	expect(onSessionCreated).toHaveBeenCalledWith("box-minted");
});

test("asks again when the binding already names the pane's chat, so a missed event does not hold it", () => {
	const recheck = mock(() => {});
	renderHook(() =>
		useCloudLaunchHold({
			...base,
			binding: { chatSessionId: "asked-for" },
			recheck,
		}),
	);
	expect(recheck).toHaveBeenCalledTimes(1);
});

test("becomes the terminal the box fell back to, instead of a chat that never starts", () => {
	const onLaunchedInTerminal = mock(() => {});
	const onSessionCreated = mock((_id: string) => {});
	renderHook(() =>
		useCloudLaunchHold({
			...base,
			binding: { chatSessionId: null },
			onLaunchedInTerminal,
			onSessionCreated,
		}),
	);
	expect(onLaunchedInTerminal).toHaveBeenCalledTimes(1);
	expect(onSessionCreated).not.toHaveBeenCalled();
});

test("leaves a pane alone once its chat is on the box", () => {
	const onSessionCreated = mock((_id: string) => {});
	renderHook(() =>
		useCloudLaunchHold({
			...base,
			stored: { live: true },
			binding: { chatSessionId: "other" },
			onSessionCreated,
		}),
	);
	expect(onSessionCreated).not.toHaveBeenCalled();
});
