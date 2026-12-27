import { afterEach, beforeEach, expect, test } from "bun:test";
import { usePresetChoice } from "./usePresetChoice";

const { act, cleanup, renderHook } = await import("@testing-library/react");
beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

test("a pick is kept per preset across agent switches and remounts", () => {
	const first = renderHook(
		(presetId: string) => usePresetChoice("k", presetId),
		{
			initialProps: "claude",
		},
	);
	act(() => first.result.current[1]("sonnet"));
	first.rerender("codex");
	expect(first.result.current[0]).toBeNull();
	first.rerender("claude");
	expect(first.result.current[0]).toBe("sonnet");
	first.unmount();
	expect(
		renderHook(() => usePresetChoice("k", "claude")).result.current[0],
	).toBe("sonnet");
});

test("clearing a pick removes its entry", () => {
	const { result } = renderHook(() => usePresetChoice("k", "claude"));
	act(() => result.current[1]("sonnet"));
	act(() => result.current[1](null));
	expect(window.localStorage.getItem("k")).toBe("{}");
});
