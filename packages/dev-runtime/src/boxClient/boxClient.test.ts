import { afterAll, describe, expect, test } from "bun:test";
import {
	existsSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
	createRemoteTools,
	type HostClient,
	type JobOutput,
} from "@superset_sh/harness/embed";
import { localBox, localJobEvents } from "../localBox/index.ts";
import {
	BOX_DIRS,
	type BoxClient,
	type BoxClientOptions,
	createBoxClient,
	jobIdFor,
} from "./boxClient.ts";

const SESSION = "11111111-1111-4111-8111-111111111111";

const waiting: (() => void)[] = [];
const route = await localJobEvents(() => {
	for (const wake of waiting.splice(0)) wake();
});
const nextEvent = (count: number) =>
	new Promise<void>((resolve) => {
		const check = () =>
			route.events.length >= count ? resolve() : waiting.push(check);
		check();
	});
afterAll(() => route.close());

function setup(
	env: Record<string, string> = {},
	commandEnv?: BoxClientOptions["commandEnv"],
) {
	const box = localBox();
	const client = createBoxClient({
		box: async () => box.commands,
		dirs: box.dirs,
		env,
		...(commandEnv ? { commandEnv } : {}),
		apiUrl: route.url,
	});
	return { box, client };
}

async function untilEnd(
	client: HostClient,
	jobId: string,
): Promise<{ last: JobOutput; output: string }> {
	let output = "";
	let offset = 0;
	for (;;) {
		const last = await client.output({
			sessionId: SESSION,
			jobId,
			fromOffset: offset,
			waitMs: 5_000,
		});
		output += last.chunk;
		offset = last.nextOffset;
		if (last.status !== "running" && last.chunk === "") return { last, output };
	}
}

const run = async (client: HostClient, command: string, callId = command) => {
	const { jobId } = await client.exec({
		callId,
		sessionId: SESSION,
		command,
	});
	return untilEnd(client, jobId);
};

describe("pdev's tools on the box client", () => {
	test("read, write, edit, ls, find, grep and bash work in a local box", async () => {
		const { box, client } = setup();
		const tools = new Map(
			createRemoteTools(client, box.dirs.agent, () => SESSION).map((tool) => [
				tool.name,
				tool,
			]),
		);
		const call = async (name: string, params: Record<string, unknown>) => {
			const tool = tools.get(name);
			if (!tool) throw new Error(`no ${name} tool`);
			const result = await tool.execute(
				`call-${name}-${Math.random()}`,
				params as never,
				undefined,
				undefined,
				{
					cwd: box.dirs.agent,
					sessionManager: {
						getSessionId: () => SESSION,
						getSessionFile: () => undefined,
					},
				} as never,
			);
			return result.content
				.map((part) => ("text" in part ? part.text : ""))
				.join("");
		};
		await call("write", { path: "notes/a.txt", content: "one\ntwo\n" });
		expect(readFileSync(join(box.dirs.agent, "notes/a.txt"), "utf8")).toBe(
			"one\ntwo\n",
		);
		expect(await call("read", { path: "notes/a.txt" })).toContain("two");
		await call("edit", {
			path: "notes/a.txt",
			edits: [{ oldText: "two", newText: "three" }],
		});
		expect(readFileSync(join(box.dirs.agent, "notes/a.txt"), "utf8")).toBe(
			"one\nthree\n",
		);
		expect(await call("ls", { path: "notes" })).toContain("a.txt");
		expect(await call("find", { pattern: "*.txt" })).toContain("notes/a.txt");
		expect(await call("grep", { pattern: "three", path: "." })).toContain(
			"a.txt",
		);
		expect(await call("bash", { command: "echo hi; pwd" })).toContain(
			box.dirs.agent,
		);
	});
});

describe("files", () => {
	test("a missing file and a folder read as clear errors, and a large one is refused", async () => {
		const { box, client } = setup();
		writeFileSync(join(box.dirs.agent, "big.txt"), "x".repeat(100));
		expect(client.readFile({ path: "none.txt" })).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
		expect(client.readFile({ path: "." })).rejects.toMatchObject({
			code: "BAD_REQUEST",
		});
		expect(
			(
				client as BoxClient & {
					readFile(input: { path: string; maxBytes: number }): Promise<unknown>;
				}
			).readFile({ path: "big.txt", maxBytes: 10 }),
		).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
		expect(await client.stat({ path: "none.txt" })).toEqual({ exists: false });
	});

	test("a file over the limit is not read whole", async () => {
		const box = localBox();
		writeFileSync(join(box.dirs.agent, "big.txt"), "x".repeat(100));
		let read = 0;
		const client = createBoxClient({
			box: async () => ({
				...box.commands,
				readFile: async (path, maxBytes) => {
					const bytes = await box.commands.readFile(path, maxBytes);
					read = bytes?.length ?? 0;
					return bytes;
				},
			}),
			dirs: box.dirs,
			maxReadBytes: 10,
		});
		await expect(client.readFile({ path: "big.txt" })).rejects.toThrow(
			"over the 10 byte limit",
		);
		expect(read).toBe(11);
	});

	test("a box that is down answers offline", async () => {
		const { box, client } = setup();
		box.up = false;
		expect(client.stat({ path: "." })).rejects.toMatchObject({
			code: "offline",
		});
	});

	test("a box that stopped is opened and prepared again for the next call", async () => {
		const first = localBox();
		const second = localBox();
		const opened: string[] = [];
		const prepared: string[] = [];
		const client = createBoxClient({
			box: async () => {
				const next = first.up ? first : second;
				opened.push(next.dirs.agent);
				return next.commands;
			},
			prepare: async () => {
				prepared.push(opened.at(-1) ?? "");
			},
		});
		await client.stat({ path: "." });
		first.up = false;
		await expect(client.stat({ path: "." })).rejects.toMatchObject({
			code: "offline",
		});
		await client.mkdir({ path: "new" });
		expect(readdirSync(second.dirs.agent)).toEqual(["new"]);
		expect(opened).toEqual([first.dirs.agent, second.dirs.agent]);
		expect(prepared).toHaveLength(2);
	});
});

describe("commands", () => {
	test("a command runs in the Dev's folder with the turn's env and its exit code", async () => {
		const { box, client } = setup({ DEV_TURN_TOKEN: "turn-token-1" });
		const { last, output } = await run(
			client,
			'pwd; echo "token=$DEV_TURN_TOKEN"; env | grep -c "^DEV_BOX_" || true; exit 3',
		);
		expect(last).toMatchObject({ status: "failed", exitCode: 3 });
		expect(output).toBe(`${box.dirs.agent}\ntoken=turn-token-1\n0\n`);
	});

	test("a call's env goes on top of the turn's", async () => {
		const { client } = setup({ DEV_TURN_TOKEN: "turn-token-1", A: "turn" });
		const { jobId } = await client.exec({
			callId: "env",
			sessionId: SESSION,
			command: 'echo "$A $DEV_TURN_TOKEN"',
			env: { A: "call" },
		});
		expect((await untilEnd(client, jobId)).output).toBe("call turn-token-1\n");
	});

	test("each command gets its own env, made from how long it may run", async () => {
		const asked: number[] = [];
		const { client } = setup(
			{ DEV_TURN_TOKEN: "step-token" },
			async ({ maxRuntimeMs }) => {
				asked.push(maxRuntimeMs);
				return { DEV_TURN_TOKEN: `token-for-${maxRuntimeMs}` };
			},
		);
		const { jobId } = await client.exec({
			callId: "own-env",
			sessionId: SESSION,
			command: 'echo "$DEV_TURN_TOKEN"',
			maxRuntimeMs: 600_000,
		});
		expect((await untilEnd(client, jobId)).output).toBe("token-for-600000\n");
		expect(asked).toEqual([600_000]);
	});

	test("the job id is a uuid from the session and the call", async () => {
		const { client } = setup();
		const { jobId } = await client.exec({
			callId: "c",
			sessionId: SESSION,
			command: "true",
		});
		expect(jobId).toBe(jobIdFor(SESSION, "c"));
		expect(jobId).toMatch(
			/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
		);
	});

	test("a second start with the same id is the same process", async () => {
		const { box, client } = setup();
		const command = "echo ran >> runs.log";
		const first = await client.exec({
			callId: "once",
			sessionId: SESSION,
			command,
		});
		await untilEnd(client, first.jobId);
		const again = await client.exec({
			callId: "once",
			sessionId: SESSION,
			command,
		});
		expect(again).toMatchObject({ jobId: first.jobId, status: "done" });
		expect(readFileSync(join(box.dirs.agent, "runs.log"), "utf8")).toBe(
			"ran\n",
		);
	});

	test("a command past its time limit ends timed out, and one stopped ends killed", async () => {
		const { client } = setup();
		const slow = await client.exec({
			callId: "slow",
			sessionId: SESSION,
			command: "sleep 30",
			maxRuntimeMs: 200,
		});
		expect((await untilEnd(client, slow.jobId)).last.status).toBe("timed_out");
		const stopped = await client.exec({
			callId: "stopped",
			sessionId: SESSION,
			command: "sleep 30",
		});
		expect(
			await client.kill({ sessionId: SESSION, jobId: stopped.jobId }),
		).toEqual({ status: "killed" });
		expect((await untilEnd(client, stopped.jobId)).last.status).toBe("killed");
	});

	test("a stopped command that ignores SIGTERM is killed after the box's short delay", async () => {
		const { client } = setup();
		const { jobId } = await client.exec({
			callId: "stubborn",
			sessionId: SESSION,
			command: 'trap "" TERM; echo ready; sleep 30',
		});
		await client.output({
			sessionId: SESSION,
			jobId,
			fromOffset: 0,
			waitMs: 5_000,
		});
		const started = Date.now();
		await client.kill({ sessionId: SESSION, jobId });
		expect((await untilEnd(client, jobId)).last.status).toBe("killed");
		expect(Date.now() - started).toBeLessThan(1_000);
	});

	test("a stopped command ends when a process that left its group still holds its output", async () => {
		const { client } = setup();
		const { jobId } = await client.exec({
			callId: "holder",
			sessionId: SESSION,
			command: `node -e 'require("child_process").spawn("sleep", ["3"], { detached: true, stdio: "inherit" }).unref()'; echo ready; sleep 30`,
		});
		await client.output({
			sessionId: SESSION,
			jobId,
			fromOffset: 0,
			waitMs: 5_000,
		});
		const started = Date.now();
		await client.kill({ sessionId: SESSION, jobId });
		expect((await untilEnd(client, jobId)).last.status).toBe("killed");
		expect(Date.now() - started).toBeLessThan(2_000);
	});

	test("a command larger than an env variable holds still runs", async () => {
		const { client } = setup();
		const text = "y".repeat(100_000);
		const { output } = await run(client, `printf %s '${text}' | wc -c`);
		expect(output.trim()).toBe("100000");
	});

	test("a command larger than one argument may be still runs", async () => {
		const { client } = setup();
		const { output, last } = await run(
			client,
			`printf %s '${"y".repeat(200_000)}' | wc -c`,
			"huge",
		);
		expect(output.trim()).toBe("200000");
		expect(last.status).toBe("done");
	});

	test("a large command in a script with more bytes than characters still runs", async () => {
		const { client } = setup();
		const { output } = await run(
			client,
			`printf %s '${"日".repeat(50_000)}' | wc -c`,
			"wide",
		);
		expect(output.trim()).toBe("150000");
	});

	test("a character cut by a read or by two writes comes whole", async () => {
		const { client } = setup();
		const text = "日".repeat(100_000);
		const { output } = await run(
			client,
			`node -e 'process.stdout.write("日".repeat(100000))'; printf '\\346'; sleep 0.3; printf '\\227\\245'`,
			"cut",
		);
		expect(output === `${text}日`).toBe(true);
	});

	test("a job whose watcher went away is lost", async () => {
		const { box, client } = setup();
		const { jobId } = await client.exec({
			callId: "gone",
			sessionId: SESSION,
			command: "sleep 30",
		});
		await client.output({
			sessionId: SESSION,
			jobId,
			fromOffset: 0,
			waitMs: 0,
		});
		await client.kill({ sessionId: SESSION, jobId });
		await untilEnd(client, jobId);
		rmSync(join(box.dirs.jobs, SESSION, `${jobId}.exit.json`));
		expect(await client.jobStatus({ sessionId: SESSION, jobId })).toMatchObject(
			{ status: "lost" },
		);
	});

	test("a job keeps nothing on the Drive: its record and output go with the box", async () => {
		const { box, client } = setup();
		const { last } = await run(client, "echo kept", "temp-only");
		expect(last.logPath.startsWith(`${box.dirs.temp}/`)).toBe(true);
		expect(readdirSync(box.dirs.agent)).toEqual([]);
		expect(BOX_DIRS.jobs.startsWith(`${BOX_DIRS.temp}/`)).toBe(true);
		rmSync(box.dirs.temp, { recursive: true, force: true });
		expect(
			await client.jobStatus({ sessionId: SESSION, jobId: last.jobId }),
		).toBeNull();
	});

	test("a list has the session's jobs, and stopping a session spares the ones named", async () => {
		const { client } = setup();
		const session = "22222222-2222-4222-8222-222222222222";
		const start = (callId: string) =>
			client.exec({ callId, sessionId: session, command: "sleep 30" });
		const [kept, stopped] = await Promise.all([
			start("kept"),
			start("stopped"),
		]);
		expect(
			await client.stopSession({ sessionId: session, except: [kept.jobId] }),
		).toEqual([stopped.jobId]);
		const listed = await client.list({ sessionId: session, status: "all" });
		expect(listed.map((job) => job.jobId).sort()).toEqual(
			[kept.jobId, stopped.jobId].sort(),
		);
		await client.kill({ sessionId: session, jobId: kept.jobId });
	});
});

describe("a job's reports", () => {
	test("its exit is posted to the API, and its status says how it ended", async () => {
		const { client } = setup();
		const before = route.events.length;
		const { jobId } = await client.exec({
			callId: "report-exit",
			sessionId: SESSION,
			command: "exit 4",
			notify: { exit: true },
		});
		await nextEvent(before + 1);
		expect(route.events.at(-1)).toEqual({ jobId, event: "exited" });
		expect(await client.jobStatus({ sessionId: SESSION, jobId })).toMatchObject(
			{ status: "failed", exitCode: 4 },
		);
	});

	test("a monitor's matching lines are posted, and taken from the box once", async () => {
		const { client } = setup();
		const before = route.events.length;
		const { jobId } = await client.exec({
			callId: "report-lines",
			sessionId: SESSION,
			command: "echo skip; echo ERROR one; sleep 30",
			notify: { exit: true, linePattern: "^ERROR" },
		});
		await nextEvent(before + 1);
		expect(route.events.at(-1)).toEqual({ jobId, event: "matched" });
		expect(await client.jobStatus({ sessionId: SESSION, jobId })).toMatchObject(
			{ lines: [], pending: 1 },
		);
		const taken = await client.jobStatus({
			sessionId: SESSION,
			jobId,
			take: true,
		});
		expect(taken).toMatchObject({
			status: "running",
			lines: ["ERROR one"],
			pending: 0,
		});
		expect(
			await client.jobStatus({ sessionId: SESSION, jobId, take: true }),
		).toMatchObject({ lines: [] });
		await client.kill({ sessionId: SESSION, jobId });
	});

	test("a report the API did not take is sent again, after the box's short retry", async () => {
		const flaky = await localJobEvents(undefined, {
			status: () => (flaky.events.length === 1 ? 503 : 204),
		});
		const box = localBox();
		const client = createBoxClient({
			box: async () => box.commands,
			dirs: box.dirs,
			apiUrl: flaky.url,
		});
		const { jobId } = await client.exec({
			callId: "retried",
			sessionId: SESSION,
			command: "true",
			notify: { exit: true },
		});
		const started = Date.now();
		while (flaky.events.length < 2)
			await new Promise((resolve) => setTimeout(resolve, 5));
		expect(Date.now() - started).toBeLessThan(1_000);
		expect(flaky.events).toEqual([
			{ jobId, event: "exited" },
			{ jobId, event: "exited" },
		]);
		await flaky.close();
	});

	test("a status can carry the end of the output", async () => {
		const { client } = setup();
		const { jobId } = await client.exec({
			callId: "tail",
			sessionId: SESSION,
			command: "seq 1 1000",
		});
		await untilEnd(client, jobId);
		const report = await client.jobStatus({
			sessionId: SESSION,
			jobId,
			tailBytes: 9,
		});
		expect(report?.tail).toBe("999\n1000\n");
		expect(
			await client.jobStatus({ sessionId: SESSION, jobId: "nothing" }),
		).toBeNull();
	});
});

describe("prepare", () => {
	test("runs once before the first call", async () => {
		const box = localBox();
		let prepared = 0;
		const client = createBoxClient({
			box: async () => box.commands,
			dirs: box.dirs,
			prepare: async (raw) => {
				prepared += 1;
				await raw.mkdir({ path: "ready" });
			},
		});
		await Promise.all([client.stat({ path: "." }), client.stat({ path: "." })]);
		expect(prepared).toBe(1);
		expect(existsSync(join(box.dirs.agent, "ready"))).toBe(true);
	});
});
