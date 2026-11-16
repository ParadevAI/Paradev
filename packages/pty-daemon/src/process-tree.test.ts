import { describe, expect, test } from "bun:test";
import {
	collectProcessSignalTargets,
	createProcessTableReader,
	hasRunningForegroundProcess,
	parseForegroundProcessState,
	parseProcessTable,
	readProcessTableAsync,
} from "./process-tree.ts";

describe("parseProcessTable", () => {
	test("parses pid/ppid/pgid/tty columns", () => {
		const rows = parseProcessTable(
			[
				"  100   1  100 ttys012  Ss",
				"  200 100  100 ttys012  S",
				"  300   1  300 ??       S",
			].join("\n"),
		);
		expect(rows).toEqual([
			{ pid: 100, ppid: 1, pgid: 100, tty: "ttys012" },
			{ pid: 200, ppid: 100, pgid: 100, tty: "ttys012" },
			{ pid: 300, ppid: 1, pgid: 300, tty: null },
		]);
	});

	test("normalizes no-tty markers to null", () => {
		for (const marker of ["??", "?", "-"]) {
			const rows = parseProcessTable(`  100   1  100 ${marker}  S`);
			expect(rows[0]?.tty).toBeNull();
		}
	});

	test("drops zombie rows", () => {
		const rows = parseProcessTable(
			["  100   1  100 ttys000  Ss", "  200 100  100 ttys000  Z"].join("\n"),
		);
		expect(rows.map((r) => r.pid)).toEqual([100]);
	});

	test("drops malformed rows", () => {
		const rows = parseProcessTable(
			["garbage", "  0  1  1 ?? S", "  100  1  0 ?? S", ""].join("\n"),
		);
		expect(rows).toEqual([]);
	});
});

describe("collectProcessSignalTargets — caller-ancestry protection", () => {
	const row = (
		pid: number,
		ppid: number,
		pgid: number,
		tty: string | null = null,
	) => ({ pid, ppid, pgid, tty });

	test("never signals a group the caller's ancestor chain belongs to", () => {
		// A target-tree member sharing a pgid with the caller's ancestor
		// (a process that never called setsid) must not drag the invoking
		// shell/terminal/test-runner into a killpg — this has SIGKILLed
		// developer sessions.
		const table = [
			row(process.pid, 4000, 5000),
			row(4000, 1, 4500), // caller's ancestor
			row(100, 1, 100), // kill root
			row(101, 100, 4500), // tree member colliding with ancestor's group
			row(102, 100, 102), // tree member in its own group
		];
		const targets = collectProcessSignalTargets(100, { table });
		const pgids = targets.filter((t) => t.target === "pgid").map((t) => t.id);
		const pids = targets.filter((t) => t.target === "pid").map((t) => t.id);
		expect(pgids).not.toContain(4500);
		expect(pgids).not.toContain(5000);
		expect(pgids).toEqual(expect.arrayContaining([100, 102]));
		// The colliding tree member itself is still signalled by pid.
		expect(pids).toEqual(expect.arrayContaining([100, 101, 102]));
		expect(pids).not.toContain(4000);
		expect(pids).not.toContain(process.pid);
	});

	test("tty straggler matching never adds the caller's ancestors", () => {
		const table = [
			row(process.pid, 4000, 5000, "ttys009"),
			row(4000, 1, 4500, "ttys009"), // ancestor on the same tty
			row(100, 1, 100, "ttys009"), // kill root on the session tty
			row(900, 1, 900, "ttys009"), // unrelated straggler on the tty
		];
		const targets = collectProcessSignalTargets(100, {
			table,
			ttyName: "ttys009",
		});
		const pids = targets.filter((t) => t.target === "pid").map((t) => t.id);
		expect(pids).toEqual(expect.arrayContaining([100, 900]));
		expect(pids).not.toContain(4000);
		expect(pids).not.toContain(process.pid);
	});
});

describe("hasRunningForegroundProcess", () => {
	test("parseForegroundProcessState compares tpgid and pgid", () => {
		expect(parseForegroundProcessState("  100   100\n")).toBe(false);
		expect(parseForegroundProcessState("  250   100\n")).toBe(true);
		expect(parseForegroundProcessState("")).toBe(false);
		expect(parseForegroundProcessState("  -1   100\n")).toBe(false);
		expect(parseForegroundProcessState("  0   100\n")).toBe(false);
	});

	test("returns false immediately for invalid pids", async () => {
		expect(await hasRunningForegroundProcess(0)).toBe(false);
		expect(await hasRunningForegroundProcess(-5)).toBe(false);
		expect(await hasRunningForegroundProcess(Number.NaN)).toBe(false);
		expect(await hasRunningForegroundProcess(1.5)).toBe(false);
	});
});

describe("readProcessTableAsync", () => {
	test("resolves null at the deadline and cleans up a child that never exits", async () => {
		const signals: Array<NodeJS.Signals | number | undefined> = [];
		let stdoutDestroyed = false;
		let stderrDestroyed = false;
		let unrefed = false;
		let savedCallback: ((error: Error | null, stdout: string) => void) | null =
			null;

		const result = await readProcessTableAsync(
			20,
			(_file, _args, _opts, cb) => {
				savedCallback = cb;
				return {
					kill: (sig) => {
						signals.push(sig);
						return true;
					},
					unref: () => {
						unrefed = true;
					},
					stdout: {
						destroy: () => {
							stdoutDestroyed = true;
						},
					},
					stderr: {
						destroy: () => {
							stderrDestroyed = true;
						},
					},
				};
			},
		);

		expect(result).toBeNull();
		expect(signals).toEqual(["SIGKILL"]);
		expect(stdoutDestroyed).toBe(true);
		expect(stderrDestroyed).toBe(true);
		expect(unrefed).toBe(true);
		// Late callback after timeout must be a safe no-op.
		expect(() => savedCallback?.(null, "  100 1 100 ?? S\n")).not.toThrow();
	});

	test("parses stdout and skips cleanup when ps finishes before the deadline", async () => {
		let killed = false;
		const result = await readProcessTableAsync(
			200,
			(_file, _args, _opts, cb) => {
				queueMicrotask(() => cb(null, "  100 1 100 ttys001 Ss\n"));
				return {
					kill: () => {
						killed = true;
						return true;
					},
					unref: () => {},
				};
			},
		);

		expect(result).toEqual([{ pid: 100, ppid: 1, pgid: 100, tty: "ttys001" }]);
		expect(killed).toBe(false);
	});

	test("coalesces concurrent reads while preserving shorter caller deadlines", async () => {
		let spawns = 0;
		const callbacks: Array<(error: Error | null, stdout: string) => void> = [];
		const readTable = createProcessTableReader((_file, _args, _opts, cb) => {
			spawns++;
			callbacks.push(cb);
			return {
				kill: () => true,
				unref: () => {},
			};
		}, 200);

		const shortWaiter = readTable(20);
		const fullWaiter = readTable();
		expect(spawns).toBe(1);

		expect(await shortWaiter).toBeNull();
		callbacks[0]?.(null, "  100 1 100 ttys001 Ss\n");
		expect(await fullWaiter).toEqual([
			{ pid: 100, ppid: 1, pgid: 100, tty: "ttys001" },
		]);

		// Next read after settlement starts a fresh ps snapshot.
		const nextRead = readTable();
		expect(spawns).toBe(2);
		callbacks[1]?.(null, "  200 1 200 ttys002 Ss\n");
		expect(await nextRead).toEqual([
			{ pid: 200, ppid: 1, pgid: 200, tty: "ttys002" },
		]);
	});
});
