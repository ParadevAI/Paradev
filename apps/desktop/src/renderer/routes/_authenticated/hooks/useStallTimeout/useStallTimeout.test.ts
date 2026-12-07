import { afterEach, describe, expect, jest, mock, test } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import { useStallTimeout } from "./useStallTimeout";

afterEach(() => {
	jest.useRealTimers();
});

describe("useStallTimeout", () => {
	test("fires only after no progress for the whole timeout", () => {
		jest.useFakeTimers();
		const onTimeout = mock(() => {});
		const { rerender, unmount } = renderHook(
			({ resetKey, active }) =>
				useStallTimeout({ active, resetKey, timeoutMs: 20, onTimeout }),
			{ initialProps: { resetKey: 0, active: true } },
		);
		act(() => jest.advanceTimersByTime(12));
		rerender({ resetKey: 1, active: true });
		act(() => jest.advanceTimersByTime(12));
		expect(onTimeout).not.toHaveBeenCalled();
		act(() => jest.advanceTimersByTime(10));
		expect(onTimeout).toHaveBeenCalledTimes(1);

		rerender({ resetKey: 2, active: false });
		act(() => jest.advanceTimersByTime(30));
		expect(onTimeout).toHaveBeenCalledTimes(1);
		unmount();
	});
});
