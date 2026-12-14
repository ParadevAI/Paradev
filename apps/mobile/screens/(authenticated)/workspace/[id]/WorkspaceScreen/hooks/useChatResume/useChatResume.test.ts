import { afterAll, afterEach, expect, test } from "bun:test";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useChatResume } = await import("./useChatResume");
type Props = Parameters<typeof useChatResume>[0];

afterEach(cleanup);

const flush = () =>
	act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 0));
	});

test("a chat resumed in place is asked about again, resumed once while it waits, and again after it was live", async () => {
	const resumed: string[] = [];
	let rechecks = 0;
	const base: Props = {
		resume: "resuming",
		sessionId: "chat-a",
		harness: "claude",
		harnessSessionId: "agent-1",
		ready: true,
		failures: 0,
		live: false,
		recheck: () => rechecks++,
		resumeChat: async (chat: { sessionId: string }) => {
			resumed.push(chat.sessionId);
		},
		onFailed: () => {
			throw new Error("the resume did not fail");
		},
		delayMs: () => 0,
	};
	const view = renderHook((props: Props) => useChatResume(props), {
		initialProps: base,
	});
	await flush();
	expect(resumed).toEqual(["chat-a"]);
	expect(rechecks).toBe(1);

	view.rerender({ ...base });
	await flush();
	expect(resumed).toEqual(["chat-a"]);

	view.rerender({ ...base, live: true });
	view.rerender({ ...base, resume: "none", live: true });
	view.rerender({ ...base, live: false });
	await flush();
	expect(resumed).toEqual(["chat-a", "chat-a"]);
});
