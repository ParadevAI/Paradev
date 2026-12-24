import { afterEach, expect, mock, test } from "bun:test";

const { cleanup, renderHook } = await import("@testing-library/react");
const { useAutoContinue } = await import("./useAutoContinue");

afterEach(cleanup);

test("a login renewed while the chat is blocked continues once, after the block clears", () => {
	const onContinue = mock(() => {});
	const { rerender } = renderHook(
		(canContinue: boolean) =>
			useAutoContinue({ wanted: true, canContinue, onContinue }),
		{ initialProps: false },
	);
	expect(onContinue).not.toHaveBeenCalled();

	rerender(true);
	expect(onContinue).toHaveBeenCalledTimes(1);

	rerender(false);
	rerender(true);
	expect(onContinue).toHaveBeenCalledTimes(1);
});
