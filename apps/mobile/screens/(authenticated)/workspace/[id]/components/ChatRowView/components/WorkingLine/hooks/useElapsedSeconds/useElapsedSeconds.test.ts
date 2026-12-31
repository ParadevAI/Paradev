import { afterAll, afterEach, beforeEach, expect, jest, test } from "bun:test";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useElapsedSeconds } = await import("./useElapsedSeconds");

const NOW = 1_780_000_000_000;

beforeEach(() => {
	jest.useFakeTimers();
	jest.setSystemTime(NOW);
});
afterEach(() => {
	cleanup();
	jest.useRealTimers();
});

function render(startedAtMs: number, ticking = true) {
	return renderHook(
		(props: { startedAtMs: number; ticking: boolean }) =>
			useElapsedSeconds(props.startedAtMs, props.ticking),
		{ initialProps: { startedAtMs, ticking } },
	);
}

test("a turn that waited goes on counting from its start, not from where the clock stopped", () => {
	const view = render(NOW - 5_000);
	expect(view.result.current).toBe(5);
	act(() => jest.advanceTimersByTime(2_000));
	expect(view.result.current).toBe(7);

	view.rerender({ startedAtMs: NOW - 5_000, ticking: false });
	act(() => jest.advanceTimersByTime(10_000));
	expect(view.result.current).toBe(7);

	view.rerender({ startedAtMs: NOW - 5_000, ticking: true });
	expect(view.result.current).toBe(17);
});

test("a host whose clock is ahead of the phone shows zero, not a negative time", () => {
	expect(render(NOW + 30_000).result.current).toBe(0);
});
