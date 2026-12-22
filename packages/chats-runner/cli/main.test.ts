import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const seen: Headers[] = [];
const asked: string[] = [];
const bodies: string[] = [];
const WATCH = {
	id: "22222222-2222-4333-8444-555555555555",
	name: "Watch #support",
	prompt: "Tell the chat about new questions.",
	paused: false,
	here: true,
	madeBy: "you",
	triggers: [{ kind: "slack", event: "message_in_channel", channels: ["C1"] }],
	names: { C1: "#support" },
};
const HIT = {
	chat: "Offsite team",
	chatId: "c1",
	messageId: "11111111-2222-4333-8444-555555555555",
	author: "Bob",
	at: "2026-12-01T09:01:00.000Z",
	snippet: "…decided on Lisbon for the offsite.",
};
const answers: Record<string, unknown> = {
	"/cli/automations": { automations: [WATCH], automation: WATCH },
	"/cli/automations/options": {
		lists: [
			{
				field: "channels",
				total: 1,
				options: [{ id: "C1", name: "#support" }],
			},
		],
	},
	[`/cli/automations/${WATCH.id}/pause`]: {
		automation: { ...WATCH, paused: true },
	},
	"/cli/search": { hits: [HIT], next: "cursor-2" },
	"/cli/messages/1a2b3c4d/around": {
		chat: "Offsite team",
		chatId: "c1",
		messages: [
			{
				id: "0a2b3c4d-0000-4000-8000-000000000000",
				author: "Alice",
				text: "Where to?",
				at: "2026-12-01T09:00:00.000Z",
			},
			{
				id: "1a2b3c4d-0000-4000-8000-000000000000",
				author: "Bob",
				text: "Lisbon.",
				at: "2026-12-01T09:01:00.000Z",
			},
		],
	},
};
const api = Bun.serve({
	port: 0,
	async fetch(request) {
		seen.push(request.headers);
		if (request.method === "POST") bodies.push(await request.text());
		const url = new URL(request.url);
		asked.push(`${url.pathname}${url.search}`);
		const file = /^\/cli\/files\/([^/]+)\/content$/.exec(url.pathname)?.[1];
		if (file)
			return new Response(`bytes of ${file}`, {
				headers: { "x-dev-file-name": "image.png" },
			});
		return Response.json(answers[url.pathname] ?? { people: [], devs: [] });
	},
});
const agentDir = mkdtempSync(join(tmpdir(), "dev-cli-"));
afterAll(() => {
	api.stop(true);
	rmSync(agentDir, { recursive: true, force: true });
});

async function output(...args: string[]) {
	asked.length = 0;
	const run = Bun.spawn(
		[process.execPath, join(import.meta.dir, "main.ts"), ...args],
		{
			env: {
				PATH: process.env.PATH ?? "",
				DEV_API_URL: api.url.href,
				DEV_GROUP_ID: "chat-1",
				DEV_AGENT_DIR: agentDir,
			},
			stdout: "pipe",
			stderr: "pipe",
		},
	);
	expect(await run.exited).toBe(0);
	return { asked: [...asked], printed: await new Response(run.stdout).text() };
}

async function dev(env: Record<string, string>, ...args: string[]) {
	seen.length = 0;
	const run = Bun.spawn(
		[process.execPath, join(import.meta.dir, "main.ts"), ...args],
		{
			env: {
				PATH: process.env.PATH ?? "",
				DEV_API_URL: api.url.href,
				DEV_GROUP_ID: "chat-1",
				...env,
			},
			stdout: "pipe",
			stderr: "pipe",
		},
	);
	expect(await run.exited).toBe(0);
	return seen.map((headers) => ({
		chat: headers.get("x-dev-chat"),
		turn: headers.get("x-dev-turn"),
	}));
}

test("dev sends the turn token from DEV_TURN_TOKEN, and none when it is not set", async () => {
	expect(await dev({ DEV_TURN_TOKEN: "turn-token-1" }, "members")).toEqual([
		{ chat: "chat-1", turn: "turn-token-1" },
	]);
	expect(await dev({}, "members")).toEqual([{ chat: "chat-1", turn: null }]);
});

test("dev chat search sends the words, limit and cursor, and prints each hit with how to read around it and page on", async () => {
	const { asked, printed } = await output(
		"chat",
		"search",
		"lisbon",
		"offsite",
		"--limit",
		"3",
		"--before",
		"cursor-1",
	);
	expect(asked).toEqual([
		"/cli/search?q=lisbon+offsite&limit=3&before=cursor-1",
	]);
	expect(printed).toBe(
		[
			"2026-12-01 09:01 Offsite team, Bob, 11111111-2222-4333-8444-555555555555:",
			"  …decided on Lisbon for the offsite.",
			"",
			"Read around a hit: dev chat read --around <id>",
			'More: dev chat search "lisbon offsite" --before cursor-2',
			"",
		].join("\n"),
	);
});

test("dev chat read --around asks for the messages around that id and marks it", async () => {
	const { asked, printed } = await output(
		"chat",
		"read",
		"--around",
		"#1a2b3c4d",
	);
	expect(asked).toEqual(["/cli/messages/1a2b3c4d/around"]);
	expect(printed).toBe(
		[
			"In Offsite team:",
			"  2026-12-01 09:00 Alice #0a2b3c4d: Where to?",
			"> 2026-12-01 09:01 Bob #1a2b3c4d: Lisbon.",
			"",
		].join("\n"),
	);
});

test("dev automations looks up a channel and creates an automation that watches it", async () => {
	const options = await output(
		"automations",
		"options",
		"slack",
		"--search",
		"support",
	);
	expect(options.asked).toEqual([
		"/cli/automations/options?source=slack&search=support",
	]);
	expect(options.printed).toBe("channels:\n  C1  #support\n");

	bodies.length = 0;
	const created = await output(
		"automations",
		"create",
		WATCH.name,
		"--prompt",
		WATCH.prompt,
		"--trigger",
		JSON.stringify(WATCH.triggers[0]),
	);
	expect(bodies.map((body) => JSON.parse(body))).toEqual([
		{ name: WATCH.name, prompt: WATCH.prompt, triggers: WATCH.triggers },
	]);
	expect(created.printed).toStartWith(
		`Created ${WATCH.id}  Watch #support (active, made by you)`,
	);
});

test("dev automations lists and pauses by id", async () => {
	expect((await output("automations", "list")).printed).toContain(
		"(C1 is #support)",
	);
	const paused = await output("automations", "pause", WATCH.id);
	expect(paused.asked).toEqual([`/cli/automations/${WATCH.id}/pause`]);
	expect(paused.printed).toContain("(paused, made by you)");
});

test("dev file get keeps two files of the same name apart, each at the path it prints", async () => {
	const first = (await output("file", "get", "file-1")).printed.trim();
	const second = (await output("file", "get", "file-2")).printed.trim();
	expect(first).toEndWith("/image.png");
	expect(readFileSync(first, "utf8")).toBe("bytes of file-1");
	expect(readFileSync(second, "utf8")).toBe("bytes of file-2");
});
