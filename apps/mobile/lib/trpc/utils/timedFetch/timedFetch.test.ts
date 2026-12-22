import { afterEach, expect, test } from "bun:test";
import { historyReadTiming, timedFetch } from "./timedFetch";

const answer: typeof fetch = async () =>
	new Response('{"ok":true}', {
		status: 200,
		headers: { "content-length": "11" },
	});

afterEach(() => {
	historyReadTiming.log = null;
});

test("a history read is logged at its headers and its body, and answers the same", async () => {
	const lines: string[] = [];
	historyReadTiming.log = (label) => lines.push(label);

	const response = await timedFetch(answer)(
		"https://api.test/api/trpc/chatHistory.events?input=1",
	);

	expect(await response.json()).toEqual({ ok: true });
	expect(response.status).toBe(200);
	expect(lines).toEqual([
		"chatHistory.events headers status=200 length=11",
		"chatHistory.events body read chars=11",
	]);
});

test("other calls are not logged", async () => {
	const lines: string[] = [];
	historyReadTiming.log = (label) => lines.push(label);

	await timedFetch(answer)("https://api.test/api/trpc/workspace.list");

	expect(lines).toEqual([]);
});
