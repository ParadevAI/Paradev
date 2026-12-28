import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolDefinition } from "@superset_sh/harness/embed";
import type { BackgroundHost, TaskRecord } from "../background/index.ts";
import { jobLogPath } from "../background/index.ts";
import { createBoxClient, OUTPUT_SCRIPT } from "../boxClient/index.ts";
import { localBox, localJobEvents } from "../localBox/index.ts";
import {
	type BackgroundToolsOptions,
	backgroundTools,
	type CommandLimits,
	interruptedCommand,
	MONITOR_LINE_PATTERN,
} from "./backgroundTools.ts";

const root = mkdtempSync(join(tmpdir(), "background-tools-"));
const routes: { close(): Promise<void> }[] = [];
afterAll(async () => {
	await Promise.all(routes.map((route) => route.close()));
	rmSync(root, { recursive: true, force: true });
});
let n = 0;
const SESSION = "11111111-1111-4111-8111-111111111111";

async function setup(
	opts: {
		canBackground?: boolean;
		limits?: Partial<CommandLimits>;
		stepLeftMs?: () => number;
		/** This many reads of a command's output fail first, as when the box is not reached. */
		unansweredReads?: number;
		noWatch?: boolean;
	} = {},
) {
	let unanswered = opts.unansweredReads ?? 0;
	const local = localBox({ root: join(root, `box-${++n}`) });
	const { jobs: jobsDir } = local.dirs;
	const matched: { lines: string[] }[] = [];
	const exited: string[] = [];
	const route = await localJobEvents(async ({ jobId, event }) => {
		if (event === "exited") exited.push(jobId);
		const report = await box.jobStatus({
			sessionId: SESSION,
			jobId,
			take: true,
		});
		if (report?.lines.length) matched.push({ lines: report.lines });
	});
	routes.push(route);
	const box = createBoxClient({
		box: async () => ({
			...local.commands,
			run: async (call) => {
				if (call.script === OUTPUT_SCRIPT && unanswered-- > 0)
					throw new Error("no answer");
				return local.commands.run(call);
			},
		}),
		dirs: local.dirs,
		env: { DEV_GROUP_ID: "g1" },
		apiUrl: route.url,
	});
	const records: (TaskRecord & { lifeMs: number; pattern?: string })[] = [];
	const host: BackgroundHost = {
		async start({ limit, ...record }) {
			if (opts.noWatch) throw new Error("no run");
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
	const toolOptions: BackgroundToolsOptions = {
		box,
		sessionId: SESSION,
		background: host,
		canBackground: opts.canBackground ?? true,
		outputFile: (jobId) => jobLogPath(jobsDir, SESSION, jobId),
		limits: { minMs: 50, ...opts.limits },
		...(opts.stepLeftMs ? { stepLeftMs: opts.stepLeftMs } : {}),
	};
	const tools = new Map(
		backgroundTools(toolOptions).map((t) => [t.name, t as ToolDefinition]),
	);
	/** What the next step hears of a call the step before it left with no result. */
	const interrupted = (
		id: string,
		name: string,
		params: Record<string, unknown>,
	) => interruptedCommand(toolOptions, { id, name, arguments: params });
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
	return {
		box,
		records,
		run,
		interrupted,
		text,
		until,
		matched,
		exited,
		jobsDir,
	};
}

async function jobsOf(s: Awaited<ReturnType<typeof setup>>) {
	for (;;) {
		const jobs = await s.box.list({ sessionId: SESSION, status: "running" });
		if (jobs.length > 0) return jobs;
	}
}

describe("bash", () => {
	test("background commands and monitors started at once stay within their limits; the process of one refused is stopped", async () => {
		const s = await setup({ limits: { backgroundCommands: 2, monitors: 1 } });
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
		const s = await setup();
		expect(
			s.text(await s.run("bash", { command: "echo hi $DEV_GROUP_ID" })),
		).toBe("hi g1\n");
		await expect(
			s.run("bash", { command: "echo nope >&2; exit 3" }),
		).rejects.toThrow("nope\n\n\nCommand exited with code 3");
	});

	test("one that a signal ended has the exit code a shell gives it", async () => {
		const s = await setup();
		await expect(
			s.run("bash", { command: "echo started; kill -9 $$" }),
		).rejects.toThrow("started\n\n\nCommand exited with code 137");
	});

	test("one whose box went away says so, and not an exit code it never had", async () => {
		const s = await setup();
		const gone = s.run("bash", { command: "echo started; sleep 30" });
		const [job] = await jobsOf(s);
		if (!job) throw new Error("no job");
		rmSync(join(s.jobsDir, SESSION, `${job.jobId}.json`));
		await expect(gone).rejects.toThrow(
			"Command didn't finish: the box it ran in stopped.",
		);
	});

	test("one goes on when the box did not answer once", async () => {
		const s = await setup({ unansweredReads: 1 });
		const built = await s.run("bash", { command: "echo built" });
		expect(s.text(built)).toBe("built\n");
	});

	test("in the background: its id and output file at once, recorded as a command that notifies on exit", async () => {
		const s = await setup();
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

	test("one whose end can't be watched is stopped, and says so", async () => {
		const s = await setup({ noWatch: true });
		await expect(
			s.run("bash", { command: "sleep 30", run_in_background: true }),
		).rejects.toThrow("It was stopped: its end could not be watched (no run)");
		await s.until(() => s.exited.length === 1);
		expect(await s.box.list({ sessionId: SESSION })).toMatchObject([
			{ status: "killed" },
		]);
	});

	test("one that outlasts its timeout moves to the background rather than being killed", async () => {
		const s = await setup();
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
		const s = await setup({ canBackground: false });
		await expect(
			s.run("bash", { command: "sleep 5", timeout: 60 }),
		).rejects.toThrow("timed out after 0 s and was stopped");
		await expect(
			s.run("bash", { command: "echo quick", run_in_background: true }),
		).rejects.toThrow("Background commands need a chat's own turn");
		expect(s.records).toEqual([]);
	});

	test("past the Dev's limit of background commands, a new one is refused, and one that outlasts its timeout is stopped", async () => {
		const s = await setup({ limits: { backgroundCommands: 1 } });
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
		const s = await setup({ canBackground: false, stepLeftMs: () => 60 });
		await expect(s.run("bash", { command: "sleep 5" })).rejects.toThrow(
			"timed out after 0 s and was stopped",
		);
	});

	test("cancelling the turn stops a command kept in it", async () => {
		const s = await setup();
		const abort = new AbortController();
		const running = s.run("bash", { command: "sleep 5" }, abort.signal);
		await new Promise((r) => setTimeout(r, 50));
		abort.abort();
		await expect(running).rejects.toThrow("Stopped: the turn was cancelled");
	});

	test("a command that starts after its turn was cancelled is stopped at once", async () => {
		const s = await setup();
		const abort = new AbortController();
		abort.abort();
		await expect(
			s.run("bash", { command: "sleep 30" }, abort.signal),
		).rejects.toThrow("Stopped: the turn was cancelled");
	});
});

describe("monitor and task_stop", () => {
	test("a monitor's every new line is reported by the box; it needs a chat's own turn", async () => {
		const s = await setup();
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
			(await setup({ canBackground: false })).run("monitor", {
				description: "x",
				command: "true",
			}),
		).rejects.toThrow("A monitor needs a chat's own turn");
	});

	test("past the Dev's limit of monitors, a new one is refused", async () => {
		const s = await setup({ limits: { monitors: 1 } });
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
		const s = await setup();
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

describe("a command a stopped step left with no result", () => {
	const start = (
		s: Awaited<ReturnType<typeof setup>>,
		callId: string,
		command: string,
	) =>
		s.box.exec({
			callId,
			sessionId: SESSION,
			command,
			notify: { exit: true },
			maxRuntimeMs: 60_000,
		});

	test("kept in the turn, it is waited for within its timeout, then moves to the background", async () => {
		const s = await setup();
		const { jobId } = await start(s, "c1", "echo started; sleep 30");
		const note = await s.interrupted("c1", "bash", {
			command: "echo started; sleep 30",
			timeout: 300,
		});
		expect(note).toContain(`moved to the background with ID ${jobId}`);
		expect(note).toContain("started");
		expect(s.records.map((r) => r.id)).toEqual([jobId]);
		await s.box.kill({ sessionId: SESSION, jobId });
	});

	test("one that ended says how, and is not recorded again", async () => {
		const s = await setup();
		await start(s, "c1", "echo built");
		const params = { command: "echo built", run_in_background: true };
		await s.until(() => s.exited.length === 1);
		expect(await s.interrupted("c1", "bash", params)).toBe(
			"it ended with exit code 0. Its output:\nbuilt\n",
		);
		expect(s.records).toEqual([]);
	});

	test("a monitor that runs is recorded as one; a command the box has no record of may have run", async () => {
		const s = await setup();
		const { jobId } = await start(s, "m1", "sleep 30");
		const params = { command: "sleep 30", description: "deploys" };
		expect(await s.interrupted("m1", "monitor", params)).toContain(
			`running with ID ${jobId}`,
		);
		expect(s.records).toMatchObject([
			{ id: jobId, kind: "monitor", description: "deploys" },
		]);
		await s.box.kill({ sessionId: SESSION, jobId });
		expect(await s.interrupted("c9", "bash", params)).toContain(
			"Check its effect before you repeat it",
		);
		expect(await s.interrupted("c9", "read", {})).toBeUndefined();
	});
});
