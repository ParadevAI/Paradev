import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AgentJobRunner, jobIdForCall } from "./runner";

let root: string;
let cwd: string;
let runner: AgentJobRunner;

function newRunner(now?: () => number) {
	return new AgentJobRunner({
		rootDir: join(root, "agent-jobs"),
		now,
	});
}

async function waitForEnd(sessionId: string, jobId: string) {
	let fromOffset = 0;
	let text = "";
	for (;;) {
		const out = await runner.output({
			sessionId,
			jobId,
			fromOffset,
			waitMs: 2_000,
		});
		text += out.chunk;
		fromOffset = out.nextOffset;
		if (out.status !== "running") return { ...out, chunk: text };
	}
}

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "agent-jobs-"));
	cwd = mkdtempSync(join(tmpdir(), "agent-jobs-cwd-"));
	runner = newRunner();
});

afterEach(() => {
	runner.stopAll();
	rmSync(root, { recursive: true, force: true });
	rmSync(cwd, { recursive: true, force: true });
});

describe("AgentJobRunner", () => {
	it("runs a command once per call id and records its exit", async () => {
		const input = {
			callId: "s1:call_1",
			sessionId: "s1",
			workspaceId: "w1",
			cwd,
			command: "echo ran >> runs.txt; echo hello",
		};
		const first = runner.start(input);
		expect(runner.hasRunning()).toBe(true);
		const second = runner.start(input);
		expect(second.jobId).toBe(first.jobId);
		expect(first.jobId).toBe(jobIdForCall("s1:call_1"));

		const out = await waitForEnd("s1", first.jobId);
		expect(out.status).toBe("done");
		expect(out.exitCode).toBe(0);
		expect(out.chunk).toBe("hello\n");
		expect(runner.hasRunning()).toBe(false);
		expect(readFileSync(join(cwd, "runs.txt"), "utf8")).toBe("ran\n");

		runner.start(input);
		expect(readFileSync(join(cwd, "runs.txt"), "utf8")).toBe("ran\n");
	});

	it("writes a log the agent can read, with a header and an exit footer", async () => {
		const job = runner.start({
			callId: "s1:call_2",
			sessionId: "s1",
			workspaceId: "w1",
			cwd,
			command: "printf 'a\\nb\\n'; exit 3",
			description: "Print two lines",
		});
		await waitForEnd("s1", job.jobId);
		const log = readFileSync(job.logPath, "utf8");
		expect(log).toContain(`description: "Print two lines"`);
		expect(log).toMatch(/status: failed\s*\n/);
		expect(log).toContain("a\nb\n");
		expect(log).toMatch(/exit_code: 3\nelapsed_ms: \d+\n---\n$/);
	});

	it("resumes output from an offset", async () => {
		const job = runner.start({
			callId: "s1:call_3",
			sessionId: "s1",
			workspaceId: "w1",
			cwd,
			command: "echo one; sleep 0.2; echo two",
		});
		const first = await runner.output({
			sessionId: "s1",
			jobId: job.jobId,
			fromOffset: 0,
			waitMs: 2_000,
		});
		expect(first.chunk).toBe("one\n");
		const end = await waitForEnd("s1", job.jobId);
		const rest = await runner.output({
			sessionId: "s1",
			jobId: job.jobId,
			fromOffset: first.nextOffset,
			waitMs: 0,
		});
		expect(end.status).toBe("done");
		expect(rest.chunk).toBe("two\n");
	});

	it("waits for a pattern instead of any new output", async () => {
		const job = runner.start({
			callId: "s1:call_4",
			sessionId: "s1",
			workspaceId: "w1",
			cwd,
			command: "echo starting; sleep 0.2; echo ready on 3000; sleep 5",
		});
		const out = await runner.output({
			sessionId: "s1",
			jobId: job.jobId,
			fromOffset: 0,
			waitMs: 3_000,
			pattern: "^ready on \\d+",
		});
		expect(out.matched).toBe(true);
		expect(out.status).toBe("running");
		expect(out.chunk).toContain("ready on 3000");
	});

	it("kills the process group", async () => {
		const job = runner.start({
			callId: "s1:call_5",
			sessionId: "s1",
			workspaceId: "w1",
			cwd,
			command: "sleep 30 & sleep 30",
		});
		runner.kill("s1", job.jobId);
		const out = await runner.output({
			sessionId: "s1",
			jobId: job.jobId,
			fromOffset: 0,
			waitMs: 0,
		});
		expect(out.status).toBe("killed");
	});

	it("marks jobs that were running when the host stopped as lost", () => {
		const job = runner.start({
			callId: "s1:call_6",
			sessionId: "s1",
			workspaceId: "w1",
			cwd,
			command: "sleep 30",
		});
		const metaPath = join(root, "agent-jobs", "s1", `${job.jobId}.json`);
		writeFileSync(metaPath, JSON.stringify({ ...job, status: "running" }));
		runner.stopAll();
		writeFileSync(metaPath, JSON.stringify({ ...job, status: "running" }));

		const restarted = newRunner();
		expect(restarted.get("s1", job.jobId).status).toBe("lost");
		expect(readFileSync(job.logPath, "utf8")).toMatch(/status: lost\s*\n/);
	});

	it("deletes finished jobs after a day", async () => {
		const job = runner.start({
			callId: "s1:call_7",
			sessionId: "s1",
			workspaceId: "w1",
			cwd,
			command: "true",
		});
		await waitForEnd("s1", job.jobId);
		const later = newRunner(() => Date.now() + 25 * 60 * 60 * 1000);
		await later.sweep();
		expect(() => later.get("s1", job.jobId)).toThrow();
	});

	it("a job the sweep cannot delete does not stop it deleting the others", async () => {
		const finishedJob = async (sessionId: string) => {
			const job = runner.start({
				callId: `${sessionId}:call_8`,
				sessionId,
				workspaceId: "w1",
				cwd,
				command: "true",
			});
			await waitForEnd(sessionId, job.jobId);
			return job;
		};
		const stuck = await finishedJob("s1");
		const other = await finishedJob("s2");
		const stuckLog = join(root, "not-removable");
		mkdirSync(join(stuckLog, "inside"), { recursive: true });
		const stuckMeta = join(root, "agent-jobs", "s1", `${stuck.jobId}.json`);
		writeFileSync(
			stuckMeta,
			JSON.stringify({
				...JSON.parse(readFileSync(stuckMeta, "utf8")),
				logPath: stuckLog,
			}),
		);

		const later = newRunner(() => Date.now() + 25 * 60 * 60 * 1000);
		await later.sweep();
		expect(() => later.get("s2", other.jobId)).toThrow();
	});

	it("tells the notifier about each new output line that matches", async () => {
		const matched: string[][] = [];
		runner.stopAll();
		runner = new AgentJobRunner({
			rootDir: join(root, "agent-jobs"),
			notifier: {
				exited: () => {},
				matched: (event) => matched.push(event.lines),
			},
		});
		const job = runner.start({
			callId: "s1:call_9",
			sessionId: "s1",
			cwd,
			command: "printf 'ok\\nERROR one\\nfine\\nERROR two'",
			notify: { linePattern: "^ERROR" },
		});
		await waitForEnd("s1", job.jobId);
		expect(matched.flat()).toEqual(["ERROR one", "ERROR two"]);
	});

	it("gives commands the base env it was made with, not the process env", async () => {
		process.env.EXEC_SERVER_TEST_SECRET = "leaked";
		runner.stopAll();
		runner = new AgentJobRunner({
			rootDir: join(root, "agent-jobs"),
			baseEnv: { PATH: process.env.PATH ?? "", KEPT: "kept" },
		});
		try {
			const job = runner.start({
				callId: "s1:call_10",
				sessionId: "s1",
				cwd,
				command: 'echo "$KEPT:$EXEC_SERVER_TEST_SECRET:$EXTRA"',
				env: { EXTRA: "extra" },
			});
			expect((await waitForEnd("s1", job.jobId)).chunk).toBe("kept::extra\n");
		} finally {
			delete process.env.EXEC_SERVER_TEST_SECRET;
		}
	});

	it("keeps each session's live jobs apart", async () => {
		const a = runner.start({
			jobId: "shared",
			callId: "a:1",
			sessionId: "A",
			cwd,
			command: "echo from-A; sleep 30",
		});
		const b = runner.start({
			jobId: "shared",
			callId: "b:1",
			sessionId: "B.1",
			cwd,
			command: "echo from-B",
		});
		expect(b.sessionId).toBe("B.1");
		expect((await waitForEnd("B.1", "shared")).chunk).toBe("from-B\n");
		runner.kill("B.1", "shared");
		expect(runner.get("A", a.jobId).status).toBe("running");
		expect(() => runner.get("C", "shared")).toThrow();
		expect(() => runner.get("B_1", "shared")).toThrow();
	});

	it("stops writing a job's log at its size limit", async () => {
		runner.stopAll();
		runner = new AgentJobRunner({
			rootDir: join(root, "agent-jobs"),
			maxLogBytes: 1_000,
		});
		const job = runner.start({
			callId: "s1:call_11",
			sessionId: "s1",
			cwd,
			command: "for i in $(seq 1 500); do echo line-$i; done",
		});
		const out = await waitForEnd("s1", job.jobId);
		expect(out.status).toBe("done");
		expect(out.chunk.startsWith("line-1\n")).toBe(true);
		expect(out.chunk).not.toContain("line-500");
		expect(out.chunk).toContain("1000 bytes");
		expect(Buffer.byteLength(out.chunk)).toBeLessThan(1_200);
	});

	it("finds a pattern on a line past the first chunk of output", async () => {
		const job = runner.start({
			callId: "s1:call_12",
			sessionId: "s1",
			cwd,
			command:
				"head -c 400000 /dev/zero | tr '\\0' 'a'; echo; echo ready on 3000; sleep 5",
		});
		const out = await runner.output({
			sessionId: "s1",
			jobId: job.jobId,
			fromOffset: 0,
			waitMs: 3_000,
			pattern: "^ready on \\d+$",
		});
		expect(out.matched).toBe(true);
		expect(out.status).toBe("running");
	});

	it("sends matched lines at most once per interval, a few at a time", async () => {
		const events: string[][] = [];
		runner.stopAll();
		runner = new AgentJobRunner({
			rootDir: join(root, "agent-jobs"),
			matchIntervalMs: 60 * 60 * 1000,
			notifier: {
				exited: () => {},
				matched: (event) => events.push(event.lines),
			},
		});
		const job = runner.start({
			callId: "s1:call_13",
			sessionId: "s1",
			cwd,
			command:
				"echo ERROR first; sleep 0.1; for i in $(seq 1 100); do echo ERROR $i; done",
			notify: { linePattern: "^ERROR" },
		});
		await waitForEnd("s1", job.jobId);
		expect(events.length).toBe(2);
		expect(events[0]).toEqual(["ERROR first"]);
		expect(events[1]?.length).toBeLessThanOrEqual(20);
	});

	it("an empty linePattern matches every line", async () => {
		const matched: string[][] = [];
		runner.stopAll();
		runner = new AgentJobRunner({
			rootDir: join(root, "agent-jobs"),
			notifier: {
				exited: () => {},
				matched: (event) => matched.push(event.lines),
			},
		});
		const job = runner.start({
			callId: "s1:call_empty",
			sessionId: "s1",
			cwd,
			command: "printf 'one\\ntwo\\n'",
			notify: { linePattern: "" },
		});
		await waitForEnd("s1", job.jobId);
		expect(matched.flat()).toEqual(["one", "two"]);
	});

	it("lists only the named session's finished jobs when two sessions share a folder name", async () => {
		const other = runner.start({
			callId: "a_b:1",
			sessionId: "a_b",
			cwd,
			command: "true",
		});
		await waitForEnd("a_b", other.jobId);
		expect(runner.list({ sessionId: "a:b", status: "all" })).toEqual([]);
		expect(
			runner.list({ sessionId: "a_b", status: "all" }).map((job) => job.jobId),
		).toEqual([other.jobId]);
	});

	it("a pattern that backtracks on a long line does not stall the process", async () => {
		const matched: string[][] = [];
		runner.stopAll();
		runner = new AgentJobRunner({
			rootDir: join(root, "agent-jobs"),
			notifier: {
				exited: () => {},
				matched: (event) => matched.push(event.lines),
			},
		});
		const line = `${"a".repeat(5_000)}!`;
		const job = runner.start({
			callId: "s1:call_slow",
			sessionId: "s1",
			cwd,
			command: `printf '${line}\\naaa\\n'`,
			notify: { linePattern: "^(a+)+$" },
		});
		const started = performance.now();
		const out = await runner.output({
			sessionId: "s1",
			jobId: job.jobId,
			fromOffset: 0,
			waitMs: 2_000,
			pattern: ".*.*.*x",
		});
		await waitForEnd("s1", job.jobId);
		expect(out.matched).toBe(false);
		expect(matched.flat()).toEqual(["aaa"]);
		expect(performance.now() - started).toBeLessThan(2_000);
	});
});
