import { afterAll, beforeEach, expect, test } from "bun:test";
import type { UserMessage } from "@superset/chat/protocol";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { useMessageEditStore } = await import(
	"../../../../../../stores/messageEditStore"
);
const { sendEdit } = await import("./sendEdit");

const MESSAGE: UserMessage = {
	id: "u1",
	kind: "user_message",
	startedAtMs: 1,
	content: [{ type: "text", text: "fix teh typo" }],
};
const LOST = new Error("no answer");
const store = useMessageEditStore;
const openText = () => store.getState().edits.old?.text;

beforeEach(() => {
	store.setState({ edits: {}, sending: {}, unanswered: {} });
	store.getState().start("old", MESSAGE);
});

function setup(answers: (() => Promise<string>)[]) {
	const sent: { text: string; commandId: string }[] = [];
	const opened: string[] = [];
	const closed: string[] = [];
	let minted = 0;
	const send = (text: string, running = false) => {
		store.getState().setText("old", text);
		return sendEdit({
			sessionId: "old",
			running,
			closeSession: (sessionId) => closed.push(sessionId),
			rewind: ({ text, commandId }) => {
				sent.push({ text, commandId });
				return answers[sent.length - 1]?.() ?? Promise.reject("unexpected");
			},
			onEdited: (nextSessionId) => opened.push(nextSessionId),
			isAnswerLost: (error) => error === LOST,
			mintId: () => `c${++minted}`,
		});
	};
	return { sent, opened, closed, send };
}

test("an edit opens the chat that replaces this one, and closes this one", async () => {
	const { opened, closed, send } = setup([async () => "new"]);
	expect(await send("fix the typo")).toEqual({
		status: "sent",
		nextSessionId: "new",
	});
	expect(opened).toEqual(["new"]);
	expect(closed).toEqual(["old"]);
	expect(openText()).toBeUndefined();
});

test("a refused edit stays open, and the next try is a new command", async () => {
	const { sent, opened, closed, send } = setup([
		() => Promise.reject("refused"),
		async () => "new",
	]);
	expect(await send("fix the typo")).toEqual({
		status: "failed",
		error: "refused",
	});
	expect([...opened, ...closed]).toEqual([]);
	expect(openText()).toBe("fix the typo");

	await send("fix the typo");
	expect(sent[1]?.commandId).not.toBe(sent[0]?.commandId);
});

test("the same edit after a lost answer repeats its command", async () => {
	const { sent, opened, send } = setup([
		() => Promise.reject(LOST),
		async () => "new",
	]);
	await send("fix the typo");
	await send("fix the typo");
	expect(sent[1]).toEqual(sent[0]);
	expect(opened).toEqual(["new"]);
});

test("a new text after a lost answer closes the chat the lost edit opened", async () => {
	const { sent, opened, closed, send } = setup([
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
	expect(openText()).toBe("fix both typos");

	expect((await send("fix both typos")).status).toBe("sent");
	expect(sent.map(({ text }) => text)).toEqual([
		"fix the typo",
		"fix the typo",
		"fix the typo",
		"fix both typos",
	]);
	expect(sent[2]?.commandId).toBe(sent[0]?.commandId);
	expect(opened).toEqual(["new"]);
	expect(closed).toEqual(["lost", "old"]);
});

test("a second send waits for the first", async () => {
	let finish = (_: string) => {};
	const { sent, send } = setup([
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	]);
	const first = send("fix the typo");
	expect(store.getState().sending).toEqual({ old: true });
	expect(await send("fix both typos")).toEqual({ status: "busy" });
	expect(sent).toHaveLength(1);

	finish("new");
	await first;
	expect(store.getState().sending).toEqual({});
});

test("an edit is not sent while the agent runs, and stays open", async () => {
	const { sent, send } = setup([]);
	expect(await send("fix the typo", true)).toEqual({ status: "running" });
	expect(sent).toEqual([]);
	expect(openText()).toBe("fix the typo");
});
