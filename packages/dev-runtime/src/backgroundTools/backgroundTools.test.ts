import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createExecServer,
	execServerHandler,
	type ProcessMatched,
} from "@superset/exec-server";
import type { ToolDefinition } from "@superset_sh/harness/embed";
import type { BackgroundHost, TaskRecord } from "../background/index.ts";
import { jobLogPath } from "../background/index.ts";
import { createBoxHost } from "../boxHost/index.ts";
import { boxHostClient } from "../runTurnStep/index.ts";
import {
	backgroundTools,
	type CommandLimits,
	MONITOR_LINE_PATTERN,
} from "./backgroundTools.ts";

const root = mkdtempSync(join(tmpdir(), "background-tools-"));
const servers: { stopAll(): void }[] = [];
afterAll(() => {
	for (const server of servers) server.stopAll();
	rmSync(root, { recursive: true, force: true });
});
let n = 0;
const SESSION = "s1";

function setup(
	opts: {
		canBackground?: boolean;
		limits?: Partial<CommandLimits>;
		stepLeftMs?: () => number;
	} = {},
) {
	const dir = join(root, `box-${++n}`);
	const agentDir = join(dir, "agent");
	const jobsDir = join(dir, "jobs");
	mkdirSync(agentDir, { recursive: true });
	const matched: ProcessMatched[] = [];
	const exited: string[] = [];
	const server = createExecServer({
		root: jobsDir,
		cwd: agentDir,
		notifier: {
			exited: (event) => void exited.push(event.processId),
			matched: (event) => void matched.push(event),
		},
	});
	servers.push(server);
	const handler = execServerHandler(server, () => true);
	const box = boxHostClient(
		createBoxHost({
			boxKey: "dev",
			ensureBox: async () => ({
				boxId: "box",
				url: "http://box.test",
				token: "t",
				expiresAt: Number.MAX_SAFE_INTEGER,
			}),
			env: { DEV_GROUP_ID: "g1" },
			fetch: async (url, init) => handler(new Request(url, init)),
		}),
		SESSION,
	);
	const records: (TaskRecord & { lifeMs: number; pattern?: string })[] = [];
	const host: BackgroundHost = {
		async start({ limit, ...record }) {
			if (records.some((r) => r.id === record.id)) return true;
			const running = records.filter(
				(r) => r.kind === record.kind && r.status === "running",
			).length;
			if (limit !== undefined && running >= limit) return false;
			records.push({
				...record,
				sessionId: SESSION,
				background: true,
				status: "running",
				startedAt: new Date().toISOString(),
			});
			return true;
		},
		async stop(id) {
			const record = records.find((r) => r.id === id);
			if (record?.status !== "running") return undefined;
			record.status = "stopped";
			await box.kill({ sessionId: SESSION, jobId: id });
			return {};
		},
		get: async (ref) => records.find((r) => r.id === ref || r.name === ref),
		inChat: async () => [...records].reverse(),
		running: async (kind) =>
			records.filter((r) => r.kind === kind && r.status === "running").length,
	};
	const tools = new Map(
		backgroundTools({
			box,
			sessionId: SESSION,
			background: host,
			canBackground: opts.canBackground ?? true,
			outputFile: (jobId) => jobLogPath(jobsDir, SESSION, jobId),
			limits: { minMs: 50, ...opts.limits },
			...(opts.stepLeftMs ? { stepLeftMs: opts.stepLeftMs } : {}),
		}).map((t) => [t.name, t as ToolDefinition]),
	);
	type Result = {
		content: { text: string }[];
		details: { backgroundTaskId?: string; taskId?: string };
	};
	let call = 0;
	const run = (
		name: string,
		params: Record<string, unknown>,
		signal?: AbortSignal,
	) =>
		tools
			.get(name)!
			.execute(
				`call-${++call}`,
				params as never,
				signal,
				undefined,
				{} as never,
			) as Promise<Result>;
	const text = (r: Result) => r.content[0]!.text;
	const until = async (check: () => boolean) => {
		while (!check()) await new Promise((r) => setTimeout(r, 5));
	};
	return { box, records, run, text, until, matched, exited, jobsDir };
}

describe("bash", () => {
	test("background commands and monitors started at once stay within their limits; the process of one refused is stopped", async () => {
		const s = setup({ limits: { backgroundCommands: 2, monitors: 1 } });
		const commands = await Promise.allSettled(
			[1, 2, 3].map(() =>
				s.run("bash", { command: "sleep 30", run_in_background: true }),
			),
		);
		const monitors = await Promise.allSettled(
			[1, 2].map((i) =>
				s.run("monitor", { description: `watch ${i}`, command: "sleep 30" }),
			),
		);
		const refused = (results: PromiseSettledResult<unknown>[]) =>
			results
				.filter((r) => r.status === "rejected")
				.map((r) => String(r.reason));
		expect(refused(commands)).toEqual([
			expect.stringContaining(
				"2 commands are running in the background already",
			),
		]);
		expect(refused(monitors)).toEqual([
			expect.stringContaining("1 monitors are running already"),
		]);
		const running = (kind: string) =>
			s.records.filter((r) => r.kind === kind && r.status === "running");
		expect(running("shell")).toHaveLength(2);
		expect(running("monitor")).toHaveLength(1);
		await s.until(() => s.exited.length === 2);
		for (const record of s.records)
			await s.box.kill({ sessionId: SESSION, jobId: record.id });
	});

	test("kept in the turn, returns its output with the turn's env; a failure is an error with its exit code", async () => {
		const s = setup();
		expect(
			s.text(await s.run("bash", { command: "echo hi $DEV_GROUP_ID" })),
		).toBe("hi g1\n");
		await expect(
			s.run("bash", { command: "echo nope >&2; exit 3" }),
		).rejects.toThrow("nope\n\n\nCommand exited with code 3");
	});

	test("in the background: its id and output file at once, recorded as a command that notifies on exit", async () => {
		const s = setup();
		const started = await s.run("bash", {
			command: "echo built",
			run_in_background: true,
			description: "the build",
		});
		const id = started.details.backgroundTaskId!;
		const file = jobLogPath(s.jobsDir, SESSION, id);
		expect(s.text(started)).toStartWith(
			`Command running in the background with ID ${id}. Its output goes to ${file}.`,
		);
		expect(s.records).toMatchObject([
			{ id, kind: "shell", description: "the build", lifeMs: 30 * 60_000 },
		]);
		await s.until(() => s.exited.includes(id));
		expect(readFileSync(file, "utf8")).toContain("built\n");
	});

	test("one that outlasts its timeout moves to the background rather than being killed", async () => {
		const s = setup();
		const result = await s.run("bash", {
			command: "echo started; sleep 0.3; echo done",
			timeout: 60,
		});
		const id = result.details.backgroundTaskId!;
		expect(s.text(result)).toStartWith(
			`Command didn't finish within its 0 s timeout, so it moved to the background with ID ${id}.\n\nIts output so far:\nstarted`,
		);
		expect(s.records).toMatchObject([{ id, kind: "shell" }]);
		await s.until(() => s.exited.includes(id));
	});

	test("without a chat's own turn it can't go to the background: past its timeout it's stopped", async () => {
		const s = setup({ canBackground: false });
		await expect(
			s.run("bash", { command: "sleep 5", timeout: 60 }),
		).rejects.toThrow("timed out after 0 s and was stopped");
		await expect(
			s.run("bash", { command: "echo quick", run_in_background: true }),
		).rejects.toThrow("Background commands need a chat's own turn");
		expect(s.records).toEqual([]);
	});

	test("past the Dev's limit of background commands, a new one is refused, and one that outlasts its timeout is stopped", async () => {
		const s = setup({ limits: { backgroundCommands: 1 } });
		const first = await s.run("bash", {
			command: "sleep 5",
			run_in_background: true,
		});
		await expect(
			s.run("bash", { command: "sleep 5", run_in_background: true }),
		).rejects.toThrow(
			"1 commands are running in the background already, the most at once",
		);
		await expect(
			s.run("bash", { command: "echo started; sleep 5", timeout: 60 }),
		).rejects.toThrow("Command timed out after 0 s and was stopped");
		expect(s.records.map((r) => r.id)).toEqual([
			first.details.backgroundTaskId!,
		]);
		await s.run("task_stop", { task_id: first.details.backgroundTaskId! });
	});

	test("one kept in the turn waits no longer than the step has left", async () => {
		const s = setup({ canBackground: false, stepLeftMs: () => 60 });
		await expect(s.run("bash", { command: "sleep 5" })).rejects.toThrow(
			"timed out after 0 s and was stopped",
		);
	});

	test("cancelling the turn stops a command kept in it", async () => {
		const s = setup();
		const abort = new AbortController();
		const running = s.run("bash", { command: "sleep 5" }, abort.signal);
		await new Promise((r) => setTimeout(r, 50));
		abort.abort();
		await expect(running).rejects.toThrow("Stopped: the turn was cancelled");
	});
});

describe("monitor and task_stop", () => {
	test("a monitor's every new line is reported by the box; it needs a chat's own turn", async () => {
		const s = setup();
		const started = await s.run("monitor", {
			description: "deploys",
			command: "echo one; echo two",
			timeout_ms: 1_000,
		});
		const id = started.details.taskId!;
		expect(s.text(started)).toStartWith(`Monitor started with ID ${id}`);
		expect(s.records).toMatchObject([
			{ id, kind: "monitor", pattern: MONITOR_LINE_PATTERN, lifeMs: 1_000 },
		]);
		await s.until(() => s.exited.includes(id));
		expect(s.matched.flatMap((event) => event.lines)).toEqual(["one", "two"]);
		await expect(
			setup({ canBackground: false }).run("monitor", {
				description: "x",
				command: "true",
			}),
		).rejects.toThrow("A monitor needs a chat's own turn");
	});

	test("past the Dev's limit of monitors, a new one is refused", async () => {
		const s = setup({ limits: { monitors: 1 } });
		const first = await s.run("monitor", {
			description: "logs",
			command: "sleep 5",
		});
		await expect(
			s.run("monitor", { description: "more logs", command: "sleep 5" }),
		).rejects.toThrow("1 monitors are running already, the most at once");
		expect(s.records).toHaveLength(1);
		await s.run("task_stop", { task_id: first.details.taskId! });
	});

	test("task_stop stops a command in this chat; one that isn't running or isn't known says so", async () => {
		const s = setup();
		const id = (
			await s.run("bash", { command: "sleep 5", run_in_background: true })
		).details.backgroundTaskId!;
		expect(s.text(await s.run("task_stop", { task_id: id }))).toBe(
			`Stopped ${id}.`,
		);
		await s.until(() => s.exited.includes(id));
		expect(s.text(await s.run("task_stop", { task_id: id }))).toBe(
			`${id} isn't running (stopped).`,
		);
		await expect(s.run("task_stop", { task_id: "sh-nope" })).rejects.toThrow(
			"No background work sh-nope",
		);
	});
});
