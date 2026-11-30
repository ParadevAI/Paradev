import { afterEach, expect, test } from "bun:test";
import { registerDom } from "../../testing/registerDom";
import { useQuestionDraft } from "./useQuestionDraft";
import { forgetQuestionDrafts, questionDraft } from "./utils/questionDrafts";

registerDom();
const { act, cleanup, renderHook } = await import("@testing-library/react");

afterEach(cleanup);

function renderDraft(sessionId: string | undefined, pending = true) {
	return renderHook(
		({ pending }) => useQuestionDraft(sessionId, "question", pending),
		{ initialProps: { pending } },
	);
}

test("keeps answers and page per session when the card mounts again", () => {
	const first = renderDraft("remount-a");
	act(() => {
		first.result.current.setValues((values) => ({ ...values, color: "red" }));
		first.result.current.setPageIndex(1);
	});
	first.unmount();

	expect(renderDraft("remount-b").result.current.values).toEqual({});

	const again = renderDraft("remount-a").result.current;
	expect(again.values).toEqual({ color: "red" });
	expect(again.pageIndex).toBe(1);
	act(() => forgetQuestionDrafts("remount-a"));
});

test("drops the draft once the question is no longer pending", () => {
	const view = renderDraft("resolved");
	act(() => {
		view.result.current.setValues(() => ({ color: "red" }));
	});
	view.rerender({ pending: false });
	expect(questionDraft("resolved", "question")).toBeUndefined();
});

test("keeps answers local when there is no session", () => {
	const first = renderDraft(undefined);
	act(() => {
		first.result.current.setValues(() => ({ color: "red" }));
	});
	expect(first.result.current.values).toEqual({ color: "red" });
	first.unmount();
	expect(renderDraft(undefined).result.current.values).toEqual({});
});
