import {
	afterAll,
	afterEach,
	beforeEach,
	expect,
	jest,
	mock,
	test,
} from "bun:test";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { cleanup, renderHook } = await import("@testing-library/react");
const { useThrottledRefresh } = await import("./useThrottledRefresh");

beforeEach(() => {
	jest.useFakeTimers();
	jest.setSystemTime(1_780_000_000_000);
});
afterEach(() => {
	cleanup();
	jest.useRealTimers();
});

function render(refresh = mock(async () => {})) {
	const view = renderHook(
		(props: { refreshKey: number }) =>
			useThrottledRefresh(props.refreshKey, refresh, 1_000),
		{ initialProps: { refreshKey: 0 } },
	);
	return { refresh, view };
}

test("a burst of changes refreshes at once and then once more after the interval", () => {
	const { refresh, view } = render();
	jest.advanceTimersByTime(5_000);
	expect(refresh).not.toHaveBeenCalled();

	view.rerender({ refreshKey: 1 });
	jest.advanceTimersByTime(1);
	expect(refresh).toHaveBeenCalledTimes(1);

	for (const refreshKey of [2, 3, 4]) {
		view.rerender({ refreshKey });
		jest.advanceTimersByTime(300);
	}
	expect(refresh).toHaveBeenCalledTimes(1);
	jest.advanceTimersByTime(100);
	expect(refresh).toHaveBeenCalledTimes(2);
});

test("a refresh slower than the interval finishes before the next one starts", async () => {
	const finish: Array<() => void> = [];
	const { refresh, view } = render(
		mock(() => new Promise<void>((resolve) => finish.push(resolve))),
	);
	view.rerender({ refreshKey: 1 });
	jest.advanceTimersByTime(1);
	view.rerender({ refreshKey: 2 });
	view.rerender({ refreshKey: 3 });
	jest.advanceTimersByTime(5_000);
	expect(refresh).toHaveBeenCalledTimes(1);

	finish[0]?.();
	for (let tick = 0; tick < 5; tick++) await Promise.resolve();
	jest.advanceTimersByTime(1);
	expect(refresh).toHaveBeenCalledTimes(2);
});

test("leaving the chat drops the refresh that waits", () => {
	const { refresh, view } = render();
	view.rerender({ refreshKey: 1 });
	view.unmount();
	jest.advanceTimersByTime(5_000);
	expect(refresh).not.toHaveBeenCalled();
});
