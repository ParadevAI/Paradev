import { afterAll, afterEach, expect, test } from "bun:test";
import type { UserMessage } from "@superset/chat/protocol";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useEditAttempts } = await import("./useEditAttempts");

afterEach(cleanup);

const MESSAGE: UserMessage = {
	id: "u1",
	kind: "user_message",
	startedAtMs: 1,
	content: [{ type: "text", text: "fix teh typo" }],
};
const LOST = new Error("no answer");

function render(answers: (() => Promise<string>)[]) {
	const sent: { text: string; commandId: string }[] = [];
	const opened: string[] = [];
	const closed: string[] = [];
	let minted = 0;
	const view = renderHook(
		({ running }: { running: boolean }) =>
			useEditAttempts({
				sessionId: "old",
				running,
				closeSession: (sessionId) => closed.push(sessionId),
				rewind: ({ text, commandId }) => {
					sent.push({ text, commandId });
					return answers[sent.length - 1]?.() ?? Promise.reject("unexpected");
				},
				onEdited: (sessionId, nextSessionId) =>
					opened.push(`${sessionId} -> ${nextSessionId}`),
				isAnswerLost: (error) => error === LOST,
				mintId: () => `c${++minted}`,
			}),
		{ initialProps: { running: false } },
	);
	const send = (text: string) =>
		act(() => view.result.current.send(MESSAGE, text));
	return { view, sent, opened, closed, send };
}

test("an edit opens the chat that replaces this one, and closes this one", async () => {
	const { opened, closed, send } = render([async () => "new"]);
	expect(await send("fix the typo")).toEqual({ status: "sent" });
	expect(opened).toEqual(["old -> new"]);
	expect(closed).toEqual(["old"]);
});

test("a refused edit keeps its text, and the next try is a new command", async () => {
	const { view, sent, opened, closed, send } = render([
		() => Promise.reject("refused"),
		async () => "new",
	]);
	expect(view.result.current.draft(MESSAGE)).toBe("fix teh typo");
	expect(await send("fix the typo")).toEqual({
		status: "failed",
		error: "refused",
	});
	expect([...opened, ...closed]).toEqual([]);
	expect(view.result.current.draft(MESSAGE)).toBe("fix the typo");

	await send("fix the typo");
	expect(sent[1]?.commandId).not.toBe(sent[0]?.commandId);
	expect(view.result.current.draft(MESSAGE)).toBe("fix teh typo");
});

test("the same edit after a lost answer repeats its command", async () => {
	const { sent, opened, send } = render([
		() => Promise.reject(LOST),
		async () => "new",
	]);
	await send("fix the typo");
	await send("fix the typo");
	expect(sent[1]).toEqual(sent[0]);
	expect(opened).toEqual(["old -> new"]);
});

test("a new text after a lost answer closes the chat the lost edit opened", async () => {
	const { view, sent, opened, closed, send } = render([
		() => Promise.reject(LOST),
		() => Promise.reject(LOST),
		async () => "lost",
		async () => "new",
	]);
	await send("fix the typo");
	expect(await send("fix both typos")).toEqual({
		status: "failed",
		error: LOST,
	});
	expect(view.result.current.draft(MESSAGE)).toBe("fix both typos");

	expect(await send("fix both typos")).toEqual({ status: "sent" });
	expect(sent.map(({ text }) => text)).toEqual([
		"fix the typo",
		"fix the typo",
		"fix the typo",
		"fix both typos",
	]);
	expect(sent[2]?.commandId).toBe(sent[0]?.commandId);
	expect(opened).toEqual(["old -> new"]);
	expect(closed).toEqual(["lost", "old"]);
});

test("a second send waits for the first", async () => {
	let finish = (_: string) => {};
	const { view, sent, send } = render([
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	]);
	let first: Promise<unknown> = Promise.resolve();
	act(() => {
		first = view.result.current.send(MESSAGE, "fix the typo");
	});
	expect(view.result.current.sending).toBe(true);
	expect(await send("fix both typos")).toEqual({ status: "busy" });
	expect(sent).toHaveLength(1);

	await act(async () => {
		finish("new");
		await first;
	});
	expect(view.result.current.sending).toBe(false);
});

test("an edit is not sent once the agent runs", async () => {
	const { view, sent, send } = render([]);
	view.rerender({ running: true });
	expect(await send("fix the typo")).toEqual({ status: "running" });
	expect(sent).toEqual([]);
});

test("an edit that finishes after its chat unmounted still says which chat it made", async () => {
	let finish = (_: string) => {};
	const { view, opened } = render([
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	]);
	let first: Promise<unknown> = Promise.resolve();
	act(() => {
		first = view.result.current.send(MESSAGE, "fix the typo");
	});
	view.unmount();
	finish("new");
	expect(await first).toEqual({ status: "sent" });
	expect(opened).toEqual(["old -> new"]);
});
