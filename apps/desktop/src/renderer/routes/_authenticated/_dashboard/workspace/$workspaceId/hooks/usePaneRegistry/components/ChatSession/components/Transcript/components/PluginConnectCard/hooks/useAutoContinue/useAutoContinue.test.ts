import { afterEach, expect, mock, test } from "bun:test";

const { cleanup, renderHook } = await import("@testing-library/react");
const { useAutoContinue } = await import("./useAutoContinue");

afterEach(cleanup);

function setup() {
	const onContinue = mock(() => {});
	const { rerender } = renderHook(
		(state: { canContinue: boolean; latest: boolean }) =>
			useAutoContinue({ startedHere: true, onContinue, ...state }),
		{ initialProps: { canContinue: false, latest: true } },
	);
	return { onContinue, rerender };
}

test("a login renewed while the chat is blocked continues once, after the block clears", () => {
	const { onContinue, rerender } = setup();
	expect(onContinue).not.toHaveBeenCalled();

	rerender({ canContinue: true, latest: true });
	expect(onContinue).toHaveBeenCalledTimes(1);

	rerender({ canContinue: false, latest: true });
	rerender({ canContinue: true, latest: true });
	expect(onContinue).toHaveBeenCalledTimes(1);
});

test("does not continue by itself once the user has moved on to another turn", () => {
	const { onContinue, rerender } = setup();
	rerender({ canContinue: false, latest: false });
	rerender({ canContinue: true, latest: false });
	expect(onContinue).not.toHaveBeenCalled();
});
