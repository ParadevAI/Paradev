import { afterEach, expect, test } from "bun:test";
import { readTiming, timedFetch } from "./timedFetch";

const answer: typeof fetch = async () =>
	new Response('{"ok":true}', {
		status: 200,
		headers: { "content-length": "11" },
	});

function collect() {
	const lines: string[] = [];
	readTiming.log = (label) => lines.push(label.replace(/#\d+/, "#n"));
	return lines;
}

afterEach(() => {
	readTiming.log = null;
});

test("a history read is logged at its start, headers and body, and answers the same", async () => {
	const lines = collect();

	const response = await timedFetch(answer)(
		"https://api.test/api/trpc/chatHistory.events?input=1",
	);

	expect(await response.json()).toEqual({ ok: true });
	expect(response.status).toBe(200);
	expect(lines).toEqual([
		"read #n chatHistory.events sent",
		"read #n chatHistory.events headers status=200 length=11",
		"read #n chatHistory.events body chars=11",
	]);
});

test("a batch logs only its chat-open reads, and a wake is told apart", async () => {
	const lines = collect();
	const url = "https://api.test/api/trpc/billing.state,cloudWorkspace.access";

	await timedFetch(answer)(url, { body: '{"0":{"json":{"wake":true}}}' });

	expect(lines[0]).toBe("read #n cloudWorkspace.access wake sent");
});

test("a read that fails is logged and still rejects", async () => {
	const lines = collect();
	const failing: typeof fetch = async () => {
		throw new TypeError("offline");
	};

	await expect(
		timedFetch(failing, /./)("https://box.test/chat-v3/trpc/getOutline"),
	).rejects.toThrow("offline");

	expect(lines).toEqual([
		"read #n getOutline sent",
		"read #n getOutline failed TypeError",
	]);
});

test("other calls are not logged", async () => {
	const lines = collect();

	await timedFetch(answer)("https://api.test/api/trpc/workspace.list");

	expect(lines).toEqual([]);
});
