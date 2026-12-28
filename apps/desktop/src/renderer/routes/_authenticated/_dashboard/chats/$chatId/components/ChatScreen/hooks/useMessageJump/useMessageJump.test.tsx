import { afterEach, describe, expect, test } from "bun:test";
import type { Message } from "@superset/chats-core";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, renderHook, waitFor } = await import(
	"@testing-library/react"
);
const { useMessageJump } = await import("./useMessageJump");

const messages = (...ids: string[]) => ids.map((id) => ({ id }) as Message);

function renderJump(ids: string[]) {
	const calls = { older: 0, missing: 0 };
	const onLoadOlder = () => {
		calls.older += 1;
	};
	const onMissing = () => {
		calls.missing += 1;
	};
	const hook = renderHook(
		(props: { ids: string[]; hasMore: boolean; loading: boolean }) =>
			useMessageJump({
				messages: messages(...props.ids),
				older: props,
				onLoadOlder,
				onMissing,
				highlightMs: 5,
			}),
		{ initialProps: { ids, hasMore: true, loading: false } },
	);
	return { ...hook, calls };
}

describe("useMessageJump", () => {
	afterEach(cleanup);

	test("highlights a loaded message for a moment", async () => {
		const { result, calls } = renderJump(["a", "b"]);
		act(() => result.current.jumpTo("a"));
		expect(result.current.highlightedId).toBe("a");
		await waitFor(() => expect(result.current.highlightedId).toBeNull());
		expect(calls).toEqual({ older: 0, missing: 0 });
	});

	test("loads older pages, one at a time, until the message is there", () => {
		const { result, rerender, calls } = renderJump(["m9"]);
		act(() => result.current.jumpTo("m1"));
		expect(calls.older).toBe(1);
		rerender({ ids: ["m9"], hasMore: true, loading: true });
		rerender({ ids: ["m5", "m9"], hasMore: true, loading: false });
		expect(calls.older).toBe(2);
		rerender({ ids: ["m1", "m5", "m9"], hasMore: false, loading: false });
		expect(result.current.highlightedId).toBe("m1");
		expect(calls).toEqual({ older: 2, missing: 0 });
	});

	test("says so once when the message is gone or a page does not load", () => {
		const { result, rerender, calls } = renderJump(["m9"]);
		act(() => result.current.jumpTo("gone"));
		rerender({ ids: ["m9"], hasMore: true, loading: true });
		rerender({ ids: ["m9"], hasMore: true, loading: false });
		expect(calls).toEqual({ older: 1, missing: 1 });
		rerender({ ids: ["m9"], hasMore: false, loading: false });
		act(() => result.current.jumpTo("gone"));
		expect(calls).toEqual({ older: 1, missing: 2 });
	});
});
