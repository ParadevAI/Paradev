import { afterEach, expect, mock, test } from "bun:test";
import { MAIN_CONVERSATION } from "../../../../../constants";

const { cleanup, renderHook } = await import("@testing-library/react");
const { useLinkedThread } = await import("./useLinkedThread");

afterEach(cleanup);

interface Link {
	enabled: boolean;
	threadId: string | undefined;
}

test("a link brings its thread to the front, or the main conversation, each time", () => {
	const calls = { onOpen: mock(), onShowMain: mock(), onShown: mock() };
	const { rerender } = renderHook(
		(link: Link) => useLinkedThread({ ...link, ...calls }),
		{ initialProps: { enabled: false, threadId: "th1" } as Link },
	);
	expect(calls.onOpen).not.toHaveBeenCalled();
	rerender({ enabled: true, threadId: "th1" });
	expect(calls.onOpen.mock.calls).toEqual([["th1"]]);
	for (const threadId of [MAIN_CONVERSATION, undefined, MAIN_CONVERSATION])
		rerender({ enabled: true, threadId });
	expect(calls.onShowMain).toHaveBeenCalledTimes(2);
	expect(calls.onShown).toHaveBeenCalledTimes(3);
	expect(calls.onOpen).toHaveBeenCalledTimes(1);
});
