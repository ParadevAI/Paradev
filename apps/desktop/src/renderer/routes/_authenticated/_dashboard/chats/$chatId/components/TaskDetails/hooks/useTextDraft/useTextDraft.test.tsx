import { afterEach, expect, mock, test } from "bun:test";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useTextDraft } = await import("./useTextDraft");

afterEach(cleanup);

test("unsaved text is saved once, also when the field goes away before the person leaves it", () => {
	const save = mock();
	const typed = renderHook(() => useTextDraft(save));
	act(() => typed.result.current.change("half a title"));
	expect(typed.result.current.draft).toBe("half a title");
	typed.unmount();
	expect(save.mock.calls).toEqual([["half a title"]]);

	const left = renderHook(() => useTextDraft(save));
	act(() => left.result.current.change("whole"));
	act(() => left.result.current.finish());
	left.unmount();
	expect(save.mock.calls).toEqual([["half a title"], ["whole"]]);
});

test("text that is dropped is not saved", () => {
	const save = mock();
	const { result, unmount } = renderHook(() => useTextDraft(save));
	act(() => result.current.change("no"));
	act(() => result.current.change(null));
	unmount();
	expect(save).not.toHaveBeenCalled();
});
