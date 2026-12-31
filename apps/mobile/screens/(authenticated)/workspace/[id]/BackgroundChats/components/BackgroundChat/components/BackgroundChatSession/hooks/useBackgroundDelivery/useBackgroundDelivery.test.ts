import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { act, cleanup, renderHook, waitFor } = await import(
	"@testing-library/react"
);
const { useBackgroundChatsStore } = await import(
	"@/screens/(authenticated)/workspace/[id]/stores/backgroundChatsStore"
);
type SendOutcome =
	import("@/screens/(authenticated)/workspace/[id]/stores/backgroundChatsStore").SendOutcome;
const { NO_PENDING_PROMPTS, usePendingPromptsStore } = await import(
	"@/screens/(authenticated)/workspace/[id]/stores/pendingPromptsStore"
);
const { retryDelayMs, useBackgroundDelivery } = await import(
	"./useBackgroundDelivery"
);

afterEach(cleanup);
beforeEach(() => {
	usePendingPromptsStore.setState(
		usePendingPromptsStore.getInitialState(),
		true,
	);
	useBackgroundChatsStore.setState(
		useBackgroundChatsStore.getInitialState(),
		true,
	);
});

const prompt = (value: string) => ({
	commandId: value,
	workspaceId: "workspace",
	content: [{ type: "text" as const, text: value }],
});
const queued = () =>
	(usePendingPromptsStore.getState().bySession.chat ?? []).map(
		(entry) => entry.commandId,
	);
const chats = () => useBackgroundChatsStore.getState();
const running = { harness: "claude", harnessSessionId: "agent-1" };

type Hold = Parameters<typeof useBackgroundDelivery>[0]["hold"];
const ready: Hold = {
	held: false,
	stopped: null,
	session: running,
	checkedAt: 0,
	recheck: () => {},
};

function box() {
	const sent: string[] = [];
	const answers: ((outcome: SendOutcome) => void)[] = [];
	const send = (entry: { commandId: string }) => {
		sent.push(entry.commandId);
		return new Promise<SendOutcome>((answer) => {
			answers.push(answer);
		});
	};
	return { sent, answers, send };
}

const noDelay = () => 0;

function render(
	hold: Hold,
	send: ReturnType<typeof box>["send"],
	delayMs: (retries: number) => number = noDelay,
) {
	return renderHook(
		(props: { hold: Hold; delayMs: (retries: number) => number }) =>
			useBackgroundDelivery({
				sessionId: "chat",
				hold: props.hold,
				prompts: usePendingPromptsStore(
					(state) => state.bySession.chat ?? NO_PENDING_PROMPTS,
				),
				send,
				delayMs: props.delayMs,
			}),
		{ initialProps: { hold, delayMs } },
	);
}

function queue(...values: string[]) {
	for (const value of values)
		usePendingPromptsStore.getState().queue("chat", prompt(value));
}

test("queued prompts go to the box in order, one request at a time", async () => {
	queue("first", "second");
	const { sent, answers, send } = box();
	render(ready, send);
	expect(sent).toEqual(["first"]);
	expect(queued()).toEqual(["first", "second"]);

	await act(async () => answers[0]?.("sent"));
	expect(sent).toEqual(["first", "second"]);
	await act(async () => answers[1]?.("sent"));
	expect(queued()).toEqual([]);
	expect(chats().sending).toEqual({});
	expect(sent).toEqual(["first", "second"]);
});

test("nothing is sent while the chat is checked or resumed", () => {
	queue("first");
	const { sent, send } = box();
	const view = render({ ...ready, held: true, session: undefined }, send);
	expect(sent).toEqual([]);
	expect(chats().gaveUp).toEqual({});

	view.rerender({ hold: ready, delayMs: noDelay });
	expect(sent).toEqual(["first"]);
});

test("a chat the box does not have gives up and keeps its prompts", () => {
	queue("first");
	const { sent, send } = box();
	render({ ...ready, session: null }, send);
	expect(sent).toEqual([]);
	expect(chats().gaveUp).toEqual({ chat: "blocked" });
	expect(queued()).toEqual(["first"]);
});

test("a chat that stays stopped gives up and keeps its prompts", () => {
	queue("first");
	const { sent, send } = box();
	render({ ...ready, stopped: { resumable: true, detail: undefined } }, send);
	expect(sent).toEqual([]);
	expect(chats().gaveUp).toEqual({ chat: "blocked" });
	expect(queued()).toEqual(["first"]);
});

test("a prompt the box refuses is not tried again", async () => {
	queue("first", "second");
	const { sent, answers, send } = box();
	render(ready, send);
	await act(async () => answers[0]?.("refused"));
	expect(sent).toEqual(["first"]);
	expect(queued()).toEqual(["first", "second"]);
	expect(chats().gaveUp).toEqual({ chat: "blocked" });
});

test("a prompt sent to a chat that is gone waits for a new check, then goes again", async () => {
	queue("first");
	const { sent, answers, send } = box();
	let rechecks = 0;
	const hold = {
		...ready,
		recheck: () => {
			rechecks += 1;
		},
	};
	const view = render(hold, send);
	await act(async () => answers[0]?.("gone"));
	expect(queued()).toEqual(["first"]);
	expect(sent).toEqual(["first"]);
	await waitFor(() => expect(rechecks).toBe(1));

	view.rerender({ hold: { ...hold, held: true }, delayMs: noDelay });
	view.rerender({
		hold: { ...hold, checkedAt: Date.now() + 1 },
		delayMs: noDelay,
	});
	await waitFor(() => expect(sent).toEqual(["first", "first"]));
	await act(async () => answers[1]?.("sent"));
	expect(queued()).toEqual([]);
	expect(chats().gaveUp).toEqual({});
});

test("a box that does not answer is asked again once a newer check answers", async () => {
	queue("first");
	const { sent, answers, send } = box();
	const view = render(ready, send);
	await act(async () => answers[0]?.("unreachable"));
	expect(sent).toEqual(["first"]);
	expect(queued()).toEqual(["first"]);

	view.rerender({
		hold: { ...ready, checkedAt: Date.now() + 1 },
		delayMs: noDelay,
	});
	await waitFor(() => expect(sent).toEqual(["first", "first"]));
	expect(chats().gaveUp).toEqual({});
});

test("the check after a try with no answer waits longer each time", async () => {
	queue("first");
	const { answers, send } = box();
	let rechecks = 0;
	const asked: number[] = [];
	const hold = {
		...ready,
		recheck: () => {
			rechecks += 1;
		},
	};
	render(hold, send, (retries) => {
		asked.push(retries);
		return retries === 1 ? 20 : 0;
	});
	await act(async () => answers[0]?.("unreachable"));
	expect(asked.at(-1)).toBe(1);
	expect(rechecks).toBe(0);
	await waitFor(() => expect(rechecks).toBe(1));
});

test("the wait before a check doubles up to a limit", () => {
	expect([0, 1, 2, 3, 5, 9].map(retryDelayMs)).toEqual([
		0, 1_000, 2_000, 4_000, 16_000, 16_000,
	]);
});

test("a request in flight when the hook closes still ends, and an unanswered prompt stays queued", async () => {
	queue("first");
	const { answers, send } = box();
	const view = render(ready, send);
	expect(chats().sending).toEqual({ chat: true });

	view.unmount();
	await act(async () => answers[0]?.("unreachable"));
	expect(queued()).toEqual(["first"]);
	expect(chats().sending).toEqual({});
});
