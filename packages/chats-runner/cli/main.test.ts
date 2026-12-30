import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const seen: Headers[] = [];
const asked: string[] = [];
const bodies: string[] = [];
const WATCH = {
	id: "22222222-2222-4333-8444-555555555555",
	title: "Watch #support",
	instructions: "Tell the chat about new questions.",
	source: "Slack · Acme",
	event: "message_in_channel",
	config: { channels: "#support" },
	more: 0,
	today: 3,
	paused: false,
	here: true,
	madeBy: "you",
};
const EVENT = {
	id: "33333333-2222-4333-8444-555555555555",
	at: "2026-12-01T09:14:00.000Z",
	trigger: WATCH.title,
	title: "How do I reset my password?",
	from: "Sam",
	outcome: "told",
	note: "Sam cannot sign in",
};
const HIT = {
	chat: "Offsite team",
	chatId: "c1",
	messageId: "11111111-2222-4333-8444-555555555555",
	author: "Bob",
	at: "2026-12-01T09:01:00.000Z",
	snippet: "…decided on Lisbon for the offsite.",
};
const THREAD = {
	id: "44444444-2222-4333-8444-555555555555",
	title: "Pay the rent",
	state: "running",
	about: "started by you",
	lastActiveAt: "2026-12-22T09:14:00.000Z",
	link: "https://app.test/chats/c1/threads/44444444",
};
const answers: Record<string, unknown> = {
	"/cli/threads": (method: string) =>
		method === "POST"
			? { thread: THREAD, actedOnBy: "you", closedQuestions: [] }
			: { threads: [THREAD], total: 30, nextOffset: 1 },
	"/cli/threads/44444444/messages": (method: string) =>
		method === "POST"
			? { thread: THREAD, actedOnBy: "Scout", closedQuestions: ["Which one?"] }
			: { thread: THREAD, messages: [], questions: [] },
	"/cli/threads/44444444/stop": {
		thread: THREAD,
		runningTurns: 1,
		waitingTurns: 0,
		background: [],
		closedQuestions: [],
		othersAtWork: [],
		taskId: null,
	},
	"/cli/triggers": (method: string) =>
		method === "POST"
			? WATCH
			: { triggers: [WATCH], total: 30, nextOffset: 1, taskUpdatesToday: 2 },
	"/cli/triggers/apps": {
		apps: [
			{
				app: "slack",
				name: "Slack",
				accounts: [{ id: WATCH.id, label: "Acme" }],
				events: [
					{
						events: ["message_in_channel"],
						config: ["channels", "actor"],
						needs: ["channels"],
					},
				],
			},
		],
		notConnected: [],
	},
	"/cli/triggers/22222222/update": { ...WATCH, title: "Watch support" },
	"/cli/triggers/22222222/pause": { ...WATCH, paused: true },
	"/cli/triggers/22222222/resume": WATCH,
	"/cli/triggers/events": { events: [EVENT], nextOffset: null },
	"/cli/triggers/events/33333333": {
		...EVENT,
		triggerId: WATCH.id,
		link: "https://acme.slack.com/p1",
		messageId: null,
		run: { status: "succeeded", startedAt: null, endedAt: null },
		content: "{}",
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
		const answer = answers[url.pathname] ?? { people: [], devs: [] };
		return Response.json(
			typeof answer === "function" ? answer(request.method) : answer,
		);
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

const refusalOf = async (...args: string[]) => {
	const run = Bun.spawn(
		[process.execPath, join(import.meta.dir, "main.ts"), ...args],
		{
			env: { PATH: process.env.PATH ?? "", DEV_API_URL: api.url.href },
			stdout: "pipe",
			stderr: "pipe",
		},
	);
	expect(await run.exited).toBe(1);
	return (await new Response(run.stderr).text()).trim();
};
const refusal = (...args: string[]) => refusalOf("trigger", ...args);

test("dev trigger add sends the app, event and config, and prints the trigger", async () => {
	bodies.length = 0;
	const { asked, printed } = await output(
		"trigger",
		"add",
		"slack",
		"--event",
		WATCH.event,
		"--account",
		"Acme",
		"--config",
		"channels=#support",
		"--config",
		"messageFilter=a=b",
		"--config",
		"channels=#random",
		"--title",
		WATCH.title,
		"--instructions",
		WATCH.instructions,
	);
	expect(asked).toEqual(["/cli/triggers"]);
	expect(bodies.map((body) => JSON.parse(body))).toEqual([
		{
			app: "slack",
			event: WATCH.event,
			account: "Acme",
			config: { channels: ["#support", "#random"], messageFilter: "a=b" },
			title: WATCH.title,
			instructions: WATCH.instructions,
		},
	]);
	expect(printed).toBe(
		"Added 22222222  Watch #support (Slack · Acme, 3 today)\n  message_in_channel; channels=#support\n  Tell the chat about new questions.\n",
	);
});

test("dev trigger add reads its instructions from a file, and a schedule needs no event", async () => {
	const path = join(tmpdir(), `instructions-${process.pid}.md`);
	await Bun.write(path, "Sum up yesterday.\n");
	bodies.length = 0;
	await output(
		"trigger",
		"add",
		"schedule",
		"--config",
		"rrule=FREQ=DAILY;BYHOUR=9",
		"--config",
		"timezone=UTC",
		"--title",
		"Digest",
		"--instructions-file",
		path,
	);
	rmSync(path);
	expect(JSON.parse(bodies[0] ?? "")).toEqual({
		app: "schedule",
		config: { rrule: "FREQ=DAILY;BYHOUR=9", timezone: "UTC" },
		title: "Digest",
		instructions: "Sum up yesterday.",
	});
});

test("dev trigger apps and list print what the API says, a page at a time", async () => {
	expect((await output("trigger", "apps")).printed).toStartWith(
		"slack (Slack: Acme, 22222222)\n  message_in_channel: channels*, actor\n",
	);
	const listed = await output(
		"trigger",
		"list",
		"--limit",
		"1",
		"--offset",
		"0",
	);
	expect(listed.asked).toEqual(["/cli/triggers?limit=1&offset=0"]);
	expect(listed.printed).toEndWith(
		"tasks  Task updates (comments on your tasks, built in, 2 today)\nMore: offset 1\n",
	);
});

test("dev trigger update, pause, resume and remove take the start of an id", async () => {
	bodies.length = 0;
	const update = await output(
		"trigger",
		"update",
		"22222222",
		"--title",
		"Watch support",
		"--config",
		"channels=#support",
	);
	expect(JSON.parse(bodies[0] ?? "")).toEqual({
		title: "Watch support",
		config: { channels: "#support" },
	});
	expect(update.printed).toStartWith("Changed 22222222  Watch support");
	expect((await output("trigger", "pause", "22222222")).printed).toStartWith(
		"Paused 22222222  Watch #support (Slack · Acme, paused)",
	);
	expect((await output("trigger", "resume", "22222222")).printed).toStartWith(
		"Resumed 22222222",
	);
	const removed = await output("trigger", "remove", "22222222");
	expect(removed.asked).toEqual(["/cli/triggers/22222222/remove"]);
	expect(removed.printed).toBe("Removed.\n");
});

test("dev trigger events and event show what came in and what the Dev did", async () => {
	const events = await output(
		"trigger",
		"events",
		"22222222",
		"--since",
		"7d",
		"--limit",
		"10",
	);
	expect(events.asked).toEqual([
		"/cli/triggers/events?id=22222222&since=7d&limit=10",
	]);
	expect(events.printed).toBe(
		"33333333  2026-12-01 09:14 UTC  Watch #support: How do I reset my password?\n  from Sam, told the chat: Sam cannot sign in\n",
	);
	expect((await output("trigger", "event", "33333333")).printed).toContain(
		"Link: https://acme.slack.com/p1",
	);
});

test("dev trigger without a verb prints its help", async () => {
	const { printed, asked } = await output("trigger");
	expect(asked).toEqual([]);
	for (const verb of ["apps", "list", "add", "update", "events", "event"])
		expect(printed).toContain(`dev trigger ${verb}`);
});

test("dev trigger says in one line what is missing or wrong, and asks the API nothing", async () => {
	asked.length = 0;
	const add = ["add", "slack", "--event", "message_in_channel"];
	const wrong: [string[], string][] = [
		[["watch"], "No dev trigger watch. The verbs: apps, list, add"],
		[["add"], "Missing the app"],
		[["add", "slack"], "Missing --event: which event of slack"],
		[add, "Missing --title"],
		[[...add, "--title", "Watch"], "Missing --instructions"],
		[
			["update", "22222222", "--config", "channels"],
			"--config takes key=value",
		],
		[[...add, "--name", "Watch"], "dev trigger add has no --name: it takes"],
		[[...add, "--title"], "Missing a value after --title"],
		[["update", "22222222"], "Nothing to change"],
		[["pause"], "Missing the id: dev trigger pause <id>"],
		[["event"], "Missing the id: dev trigger event <id>"],
	];
	const said = await Promise.all(wrong.map(([args]) => refusal(...args)));
	for (const [index, [, expected]] of wrong.entries())
		expect(said[index]).toStartWith(expected);
	expect(said.map((line) => line.split("\n").length)).toEqual(
		wrong.map(() => 1),
	);
	expect(asked).toEqual([]);
});

test("dev thread list and read print what the API says, a page at a time", async () => {
	const listed = await output(
		"thread",
		"list",
		"--status",
		"running",
		"--limit",
		"1",
	);
	expect(listed.asked).toEqual(["/cli/threads?status=running&limit=1"]);
	expect(listed.printed).toBe(
		`44444444  Pay the rent (running, started by you, last active 2026-12-22 09:14 UTC)\n  ${THREAD.link}\n30 in all. More: offset 1\n`,
	);
	const read = await output("thread", "read", "44444444", "--limit", "5");
	expect(read.asked).toEqual(["/cli/threads/44444444/messages?limit=5"]);
	expect(read.printed).toEndWith("No messages.\n");
});

test("dev thread send, start and stop post, and say who acts and what stopped", async () => {
	bodies.length = 0;
	const sent = await output("thread", "send", "44444444", "The joint one");
	expect(sent.asked).toEqual(["/cli/threads/44444444/messages"]);
	expect(sent.printed).toContain('Closed its question: "Which one?".');
	expect(sent.printed).toEndWith("Scout acts on it there.\n");
	const started = await output("thread", "start", "Pay the rent");
	expect(started.asked).toEqual(["/cli/threads"]);
	expect(started.printed).toStartWith("Started 44444444  Pay the rent");
	const stopped = await output("thread", "stop", "44444444");
	expect(stopped.asked).toEqual(["/cli/threads/44444444/stop"]);
	expect(stopped.printed).toContain("What ended: 1 running turn.");
	expect(bodies.map((body) => JSON.parse(body))).toEqual([
		{ text: "The joint one" },
		{ text: "Pay the rent" },
		{},
	]);
});

test("dev thread prints its help, and says in one line what is missing or wrong", async () => {
	const { printed } = await output("thread");
	for (const verb of ["list", "read", "send", "start", "stop"])
		expect(printed).toContain(`dev thread ${verb}`);
	asked.length = 0;
	const wrong: [string[], string][] = [
		[["watch"], "No dev thread watch. The verbs: list, read, send"],
		[["read"], "Missing the id: dev thread read <id>"],
		[["send", "44444444"], "Missing the message: dev thread send <id>"],
		[["start"], "Missing the message: dev thread start"],
		[["list", "--state", "done"], "dev thread list has no --state: it takes"],
		[["list", "--status"], "Missing a value after --status"],
		[["stop", "44444444", "55555555"], "dev thread stop takes one id"],
	];
	const said = await Promise.all(
		wrong.map(([args]) => refusalOf("thread", ...args)),
	);
	for (const [index, [, expected]] of wrong.entries())
		expect(said[index]).toStartWith(expected);
	expect(said.map((line) => line.split("\n").length)).toEqual(
		wrong.map(() => 1),
	);
	expect(asked).toEqual([]);
});

test("dev file get keeps two files of the same name apart, each at the path it prints", async () => {
	const first = (await output("file", "get", "file-1")).printed.trim();
	const second = (await output("file", "get", "file-2")).printed.trim();
	expect(first).toEndWith("/image.png");
	expect(readFileSync(first, "utf8")).toBe("bytes of file-1");
	expect(readFileSync(second, "utf8")).toBe("bytes of file-2");
});
