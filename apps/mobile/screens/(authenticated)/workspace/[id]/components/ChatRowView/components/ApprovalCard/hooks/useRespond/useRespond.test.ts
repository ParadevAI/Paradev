import { afterAll, afterEach, expect, test } from "bun:test";
import type { ApprovalRequest, Decision } from "@superset/chat/protocol";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useRespond } = await import("./useRespond");

afterEach(cleanup);

const link: ApprovalRequest = {
	id: "approval-1",
	kind: "approval_request",
	startedAtMs: 1,
	targetItemId: null,
	title: "Sign in to Linear",
	status: "pending",
	link: { url: "https://linear.app/oauth/authorize" },
};

function render(opens: boolean) {
	const opened: string[] = [];
	const sent: Decision[] = [];
	let finish = () => {};
	const view = renderHook(() =>
		useRespond({
			approval: link,
			onRespond: (_id, decision) => {
				sent.push(decision);
				return new Promise<void>((resolve) => {
					finish = resolve;
				});
			},
			openLink: async (url) => {
				opened.push(url);
				return opens;
			},
		}),
	);
	return { view, opened, sent, finish: () => finish() };
}

test("a link that will not open is not reported as opened and can be tried again", async () => {
	const { view, opened, sent } = render(false);
	await act(() => view.result.current.respond({ type: "accept" }));
	expect(opened).toEqual(["https://linear.app/oauth/authorize"]);
	expect(sent).toEqual([]);
	expect(view.result.current.sending).toBe(false);
});

test("holds the buttons until the answer arrives, and declining opens nothing", async () => {
	const { view, opened, sent, finish } = render(true);
	await act(async () => {
		void view.result.current.respond({ type: "decline" });
	});
	expect(view.result.current.sending).toBe(true);
	expect(opened).toEqual([]);
	expect(sent).toEqual([{ type: "decline" }]);
	await act(async () => finish());
	expect(view.result.current.sending).toBe(false);
});

test("two taps before the card draws again open the link and answer once", async () => {
	const { view, opened, sent, finish } = render(true);
	const { respond } = view.result.current;
	await act(async () => {
		void respond({ type: "accept" });
		void respond({ type: "accept" });
	});
	expect(opened).toEqual(["https://linear.app/oauth/authorize"]);
	expect(sent).toEqual([{ type: "accept" }]);
	await act(async () => finish());
});
