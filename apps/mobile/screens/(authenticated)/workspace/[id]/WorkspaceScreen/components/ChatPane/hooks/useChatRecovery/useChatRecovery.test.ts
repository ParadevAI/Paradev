import { afterAll, afterEach, expect, test } from "bun:test";
// React keeps the timers it loads with; loaded after registerDom, they die with this file's window.
import "react-dom/client";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { act, cleanup, renderHook, waitFor } = await import(
	"@testing-library/react"
);
const { MAX_RESUMES, useChatRecovery } = await import("./useChatRecovery");

afterEach(cleanup);

const stoppedCheck = {
	live: false,
	session: { harness: "claude", harnessSessionId: "agent-1" },
};
const liveCheck = { ...stoppedCheck, live: true };

const noDelay = () => 0;

function render(resume: () => Promise<void>, check = stoppedCheck) {
	const rechecks = { count: 0 };
	const view = renderHook(
		(props: { check: typeof stoppedCheck; checking: boolean }) =>
			useChatRecovery({
				...props,
				recheck: () => {
					rechecks.count += 1;
				},
				resume,
				describe: (error) => String(error),
				delayMs: noDelay,
			}),
		{ initialProps: { check, checking: false } },
	);
	return { view, rechecks };
}

test("a chat the box stopped resumes once, holds prompts, and asks the box again", async () => {
	let finish = () => {};
	const calls: unknown[] = [];
	const { view, rechecks } = render((chat) => {
		calls.push(chat);
		return new Promise<void>((resolve) => {
			finish = resolve;
		});
	});
	expect(view.result.current.holding).toBe(true);
	await waitFor(() => expect(calls).toHaveLength(1));
	expect(calls[0]).toEqual({ harness: "claude", harnessSessionId: "agent-1" });

	await act(async () => finish());
	expect(rechecks.count).toBe(1);
	view.rerender({ check: stoppedCheck, checking: true });
	expect(view.result.current.holding).toBe(true);
	view.rerender({ check: liveCheck, checking: false });
	expect(view.result.current).toMatchObject({ holding: false, stopped: null });
	expect(calls).toHaveLength(1);
});

test("a chat that will not resume stops after the limit and resumes again on request", async () => {
	let calls = 0;
	const { view } = render(() => {
		calls += 1;
		return Promise.reject("agent exited");
	});
	await waitFor(() => expect(view.result.current.stopped).not.toBeNull());
	expect(calls).toBe(MAX_RESUMES);
	expect(view.result.current.stopped).toEqual({
		resumable: true,
		detail: "agent exited",
	});

	await act(async () => view.result.current.resume());
	expect(calls).toBe(MAX_RESUMES + 1);
});

test("a chat a person closed is not resumed until asked", async () => {
	let calls = 0;
	const closed = {
		live: false,
		session: { ...stoppedCheck.session, closedByUser: true },
	};
	const { view } = render(() => {
		calls += 1;
		return Promise.resolve();
	}, closed);
	await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
	expect(calls).toBe(0);
	expect(view.result.current.stopped?.resumable).toBe(true);
	await act(async () => view.result.current.resume());
	expect(calls).toBe(1);
});
