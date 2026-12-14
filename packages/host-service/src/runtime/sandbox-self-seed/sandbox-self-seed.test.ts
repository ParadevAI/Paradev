import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isTerminalReserved } from "../../terminal/reserved-terminals";
import {
	readPendingLaunchReport,
	withoutPendingLaunchReport,
	withPendingLaunchReport,
} from "./launchMarker";
import {
	closeOnSuccess,
	type RunTerminalStarter,
	reserveBootRunTerminal,
	resumeSandboxStartHookRun,
	runSandboxStartHook,
	type SandboxIdentity,
	type StartHookFiles,
	startHookPlan,
} from "./sandbox-self-seed";

const claim = "claude 2026-05-01T00:00:00.000Z\n";
const report = {
	kind: "chat" as const,
	sessionId: "22222222-2222-4222-8222-222222222222",
	terminalId: "term-1",
	automationRunId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
};

describe("launch marker recovery", () => {
	test("keeps a pending report beside the claim so a restart does not relaunch", () => {
		const marker = withPendingLaunchReport(claim, report);
		expect(readPendingLaunchReport(marker)).toEqual(report);
		expect(marker.startsWith("claude ")).toBe(true);
		const cleared = withoutPendingLaunchReport(marker);
		expect(readPendingLaunchReport(cleared)).toBeNull();
		expect(cleared.startsWith("claude ")).toBe(true);
	});

	test("ignores a claim with no pending report", () => {
		expect(readPendingLaunchReport(claim)).toBeNull();
		expect(readPendingLaunchReport("pending-report not-json\n")).toBeNull();
	});
});

describe("startHookPlan", () => {
	let root: string;
	let previousRunMode: string | undefined;

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "start-hook-test-"));
		previousRunMode = process.env.SUPERSET_HOST_RUN_MODE;
		process.env.SUPERSET_HOST_RUN_MODE = "sandbox";
		process.env.SUPERSET_ENVIRONMENT_CONFIG_PATH = join(
			root,
			"environment.toml",
		);
	});

	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
		if (previousRunMode === undefined)
			delete process.env.SUPERSET_HOST_RUN_MODE;
		else process.env.SUPERSET_HOST_RUN_MODE = previousRunMode;
		delete process.env.SUPERSET_ENVIRONMENT_CONFIG_PATH;
	});

	function planFor(toml: string) {
		writeFileSync(join(root, "environment.toml"), toml, "utf-8");
		return startHookPlan({
			worktreePath: root,
			workspaceId: "ws-1",
		} as SandboxIdentity);
	}

	test("runs the cloud setup, then the default terminal", () => {
		expect(
			planFor(
				'[setup]\nrun = "local-setup"\n[setup.cloud]\nrun = "cloud-setup"\n[terminals.dev]\nrun = "bun dev"\ndefault = true\n',
			),
		).toEqual({ setup: "cloud-setup", run: { command: "bun dev" } });
	});

	test("chains setup so it stops at its first failure", () => {
		expect(
			planFor(
				'[setup.cloud]\nrun = ["false", "touch ready"]\n[terminals.dev]\nrun = "bun dev"\ndefault = true\n',
			),
		).toEqual({
			setup: "false && touch ready",
			run: { command: "bun dev" },
		});
	});

	test("keeps the default terminal's cwd for its terminal session", () => {
		expect(
			planFor(
				'[terminals.web]\nrun = "npm run dev"\ncwd = "apps/web"\ndefault = true\n',
			),
		).toEqual({
			setup: null,
			run: { command: "npm run dev", cwd: "apps/web" },
		});
	});
});

describe("start hook run terminal", () => {
	let root: string;
	let files: StartHookFiles;
	let previousRunMode: string | undefined;
	const ctx = {} as Parameters<typeof runSandboxStartHook>[0];

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "start-hook-run-"));
		files = {
			marker: join(root, "start-hook.pid"),
			log: join(root, "start-hook.log"),
			runTerminal: join(root, "start-hook-run-terminal"),
			lastRunTerminal: join(root, "last-run-terminal"),
		};
		previousRunMode = process.env.SUPERSET_HOST_RUN_MODE;
		process.env.SUPERSET_HOST_RUN_MODE = "sandbox";
		process.env.SUPERSET_ENVIRONMENT_CONFIG_PATH = join(
			root,
			"environment.toml",
		);
	});

	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
		if (previousRunMode === undefined)
			delete process.env.SUPERSET_HOST_RUN_MODE;
		else process.env.SUPERSET_HOST_RUN_MODE = previousRunMode;
		delete process.env.SUPERSET_ENVIRONMENT_CONFIG_PATH;
	});

	function identityWith(toml: string): SandboxIdentity {
		writeFileSync(join(root, "environment.toml"), toml, "utf-8");
		return { worktreePath: root, workspaceId: "ws-1" } as SandboxIdentity;
	}

	function fakeStarter(
		live: string[] = [],
		gone: string[] = [],
		unreachable: string[] = [],
	) {
		const started: string[] = [];
		const ids: string[] = [];
		const starter: RunTerminalStarter = {
			isLive: async (terminalId) => live.includes(terminalId),
			start: async (run, terminalId) => {
				if (gone.includes(terminalId))
					return { error: "has ended", ended: true };
				if (unreachable.includes(terminalId))
					return { error: "daemon unavailable" };
				started.push(run.command);
				ids.push(terminalId);
				return { terminalId, pid: 4242 };
			},
		};
		return { starter, started, ids };
	}

	async function until(check: () => boolean) {
		for (let i = 0; i < 200 && !check(); i++) await Bun.sleep(10);
	}

	test("starts the run terminal once setup exits and records it", async () => {
		const identity = identityWith(
			'[setup.cloud]\nrun = "true"\n[terminals.dev]\nrun = "bun dev"\ndefault = true\n',
		);
		const { starter, started, ids } = fakeStarter();
		await runSandboxStartHook(ctx, identity, { files, starter });
		await until(() => started.length > 0);
		expect(started).toEqual(["bun dev"]);
		const [terminalId] = ids;
		expect(readFileSync(files.runTerminal, "utf8").trim()).toBe(
			terminalId ?? "",
		);
		expect(readFileSync(files.lastRunTerminal, "utf8").trim()).toBe(
			terminalId ?? "",
		);
	});

	test("after a wake, runs in the terminal the previous boot used", async () => {
		const identity = identityWith(
			'[terminals.dev]\nrun = "bun dev"\ndefault = true\n',
		);
		writeFileSync(files.lastRunTerminal, "term-before-sleep\n");
		const { starter, ids } = fakeStarter();
		await runSandboxStartHook(ctx, identity, { files, starter });
		expect(ids).toEqual(["term-before-sleep"]);
		expect(readFileSync(files.runTerminal, "utf8").trim()).toBe(
			"term-before-sleep",
		);
	});

	test("after a wake, a closed run terminal is replaced by a new one", async () => {
		const identity = identityWith(
			'[terminals.dev]\nrun = "bun dev"\ndefault = true\n',
		);
		writeFileSync(files.lastRunTerminal, "term-closed\n");
		const { starter, ids } = fakeStarter([], ["term-closed"]);
		await runSandboxStartHook(ctx, identity, { files, starter });
		const [terminalId] = ids;
		expect(ids).toHaveLength(1);
		expect(terminalId).not.toBe("term-closed");
		expect(readFileSync(files.lastRunTerminal, "utf8").trim()).toBe(
			terminalId ?? "",
		);
	});

	test("a multi-line setup command never reaches the log; its exit is stamped in the boot log", async () => {
		const bootLog = join(root, "boot.log");
		const previousBootLog = process.env.SUPERSET_SANDBOX_BOOT_LOG;
		process.env.SUPERSET_SANDBOX_BOOT_LOG = bootLog;
		const printed: unknown[] = [];
		const spies = (["log", "warn", "error"] as const).map((method) =>
			spyOn(console, method).mockImplementation((...args) => {
				printed.push(...args);
			}),
		);
		try {
			const identity = identityWith(
				'[setup.cloud]\nrun = """\necho LINE-ONE\necho LINE-TWO-SECRET\nexit 3\n"""\n',
			);
			const outcome = await runSandboxStartHook(ctx, identity, {
				files,
				starter: fakeStarter().starter,
			});
			expect(outcome).toMatchObject({ started: false, exitCode: 3 });
			await until(() => readFileSync(bootLog, "utf8").includes("hook."));
		} finally {
			for (const spy of spies) spy.mockRestore();
			if (previousBootLog === undefined)
				delete process.env.SUPERSET_SANDBOX_BOOT_LOG;
			else process.env.SUPERSET_SANDBOX_BOOT_LOG = previousBootLog;
		}
		expect(JSON.stringify(printed)).not.toMatch(/LINE-ONE|LINE-TWO-SECRET/);
		expect(printed.join("\n")).toMatch(
			/\[sandbox\] hook outcome \(hook, outcome, command chars\):\nstart\nfailed \(exit 3\)\n\d+/,
		);
		expect(readFileSync(bootLog, "utf8")).toMatch(
			/^\d{13} hook\.failed exit=3 ms=\d+\n$/,
		);
	});

	test("a setup that succeeds is stamped exited 0 in the boot log", async () => {
		const bootLog = join(root, "boot.log");
		const previousBootLog = process.env.SUPERSET_SANDBOX_BOOT_LOG;
		process.env.SUPERSET_SANDBOX_BOOT_LOG = bootLog;
		try {
			const identity = identityWith('[setup.cloud]\nrun = "true"\n');
			await runSandboxStartHook(ctx, identity, {
				files,
				starter: fakeStarter().starter,
			});
			await until(() => existsSync(bootLog));
		} finally {
			if (previousBootLog === undefined)
				delete process.env.SUPERSET_SANDBOX_BOOT_LOG;
			else process.env.SUPERSET_SANDBOX_BOOT_LOG = previousBootLog;
		}
		expect(readFileSync(bootLog, "utf8")).toMatch(
			/^\d{13} hook\.exited exit=0 ms=\d+\n$/,
		);
	});

	test("a forced re-run keeps the run terminal that is still live", async () => {
		const identity = identityWith(
			'[terminals.dev]\nrun = "bun dev"\ndefault = true\n',
		);
		writeFileSync(files.runTerminal, "term-live\n");
		const { starter, started } = fakeStarter(["term-live"]);
		const outcome = await runSandboxStartHook(ctx, identity, {
			force: true,
			files,
			starter,
		});
		expect(outcome.started).toBe(true);
		expect(started).toEqual([]);
	});

	test("after a restart, starts the run once the recorded setup has exited", async () => {
		const identity = identityWith(
			'[setup.cloud]\nrun = "true"\n[terminals.dev]\nrun = "bun dev"\ndefault = true\n',
		);
		const exitedSetup = spawnSync("true").pid;
		writeFileSync(files.marker, `${exitedSetup}\n`);
		const { starter, started } = fakeStarter();
		await resumeSandboxStartHookRun(ctx, identity, { files, starter });
		expect(started).toEqual(["bun dev"]);
	});

	test("after a restart, re-attaches the recorded run terminal", async () => {
		const identity = identityWith(
			'[terminals.dev]\nrun = "bun dev"\ndefault = true\n',
		);
		writeFileSync(files.runTerminal, "term-live\n");
		const checked: string[] = [];
		const { starter, started } = fakeStarter();
		starter.isLive = async (terminalId) => {
			checked.push(terminalId);
			return true;
		};
		await resumeSandboxStartHookRun(ctx, identity, { files, starter });
		expect(checked).toEqual(["term-live"]);
		expect(started).toEqual([]);
	});

	test("after a wake, a terminal that fails to start keeps its id for the next try", async () => {
		const identity = identityWith(
			'[terminals.dev]\nrun = "bun dev"\ndefault = true\n',
		);
		writeFileSync(files.lastRunTerminal, "term-before-sleep\n");
		const { starter, ids } = fakeStarter([], [], ["term-before-sleep"]);
		await runSandboxStartHook(ctx, identity, { files, starter });
		expect(ids).toEqual([]);
		expect(readFileSync(files.lastRunTerminal, "utf8").trim()).toBe(
			"term-before-sleep",
		);
	});

	test("never types the run into a shell that already holds the previous id", async () => {
		const identity = identityWith(
			'[terminals.dev]\nrun = "bun dev"\ndefault = true\n',
		);
		writeFileSync(files.lastRunTerminal, "term-shell\n");
		const { starter, ids } = fakeStarter(["term-shell"]);
		await runSandboxStartHook(ctx, identity, { files, starter });
		expect(ids).toHaveLength(1);
		expect(ids[0]).not.toBe("term-shell");
	});

	test("a pane waits for the previous boot's run terminal until this boot's run starts", async () => {
		const identity = identityWith(
			'[terminals.dev]\nrun = "bun dev"\ndefault = true\n',
		);
		writeFileSync(files.lastRunTerminal, "term-reserved\n");
		reserveBootRunTerminal(files, 60_000);
		expect(isTerminalReserved("term-reserved")).toBe(true);
		await runSandboxStartHook(ctx, identity, {
			files,
			starter: fakeStarter().starter,
		});
		expect(isTerminalReserved("term-reserved")).toBe(false);
	});

	test("a pane stops waiting when this boot has no run", async () => {
		const identity = identityWith('[setup.cloud]\nrun = "sleep 0.2"\n');
		writeFileSync(files.lastRunTerminal, "term-no-run\n");
		reserveBootRunTerminal(files, 60_000);
		const hook = runSandboxStartHook(ctx, identity, {
			files,
			starter: fakeStarter().starter,
		});
		expect(isTerminalReserved("term-no-run")).toBe(false);
		await hook;
	});

	test("a pane stops waiting soon when the start hook never comes", async () => {
		writeFileSync(files.lastRunTerminal, "term-no-hook\n");
		reserveBootRunTerminal(files, 1);
		await until(() => !isTerminalReserved("term-no-hook"));
		expect(isTerminalReserved("term-no-hook")).toBe(false);
	});

	test("a pane keeps waiting while setup runs", async () => {
		const identity = identityWith(
			'[setup.cloud]\nrun = "sleep 0.2"\n[terminals.dev]\nrun = "bun dev"\ndefault = true\n',
		);
		writeFileSync(files.lastRunTerminal, "term-setup\n");
		reserveBootRunTerminal(files, 1);
		const hook = runSandboxStartHook(ctx, identity, {
			files,
			starter: fakeStarter().starter,
		});
		await Bun.sleep(5);
		expect(isTerminalReserved("term-setup")).toBe(true);
		await hook;
		await until(() => !isTerminalReserved("term-setup"));
		expect(isTerminalReserved("term-setup")).toBe(false);
	});

	test("a restart on the same boot reserves nothing", () => {
		writeFileSync(files.lastRunTerminal, "term-this-boot\n");
		writeFileSync(files.runTerminal, "term-this-boot\n");
		reserveBootRunTerminal(files, 60_000);
		expect(isTerminalReserved("term-this-boot")).toBe(false);
	});

	test("two callers at once start one run terminal", async () => {
		const identity = identityWith(
			'[terminals.dev]\nrun = "bun dev"\ndefault = true\n',
		);
		const { starter, started } = fakeStarter();
		await Promise.all([
			runSandboxStartHook(ctx, identity, { force: true, files, starter }),
			runSandboxStartHook(ctx, identity, { force: true, files, starter }),
		]);
		expect(started).toEqual(["bun dev"]);
	});
});

describe("closeOnSuccess", () => {
	function shellAfter(shell: string, command: string): string {
		return spawnSync(shell, ["-f", "-s"], {
			input: `${closeOnSuccess(command, `/usr/bin/${shell}`)}\necho still-open\n`,
			encoding: "utf8",
			env: { PATH: process.env.PATH ?? "" },
		}).stdout;
	}

	for (const shell of ["bash", "zsh"].filter(
		(name) => spawnSync("which", [name]).status === 0,
	)) {
		test(`${shell}: ends the shell when the start script succeeds`, () => {
			expect(shellAfter(shell, "true")).not.toContain("still-open");
		});

		test(`${shell}: keeps the shell open on a failed start script`, () => {
			expect(shellAfter(shell, "false")).toContain("still-open");
		});

		test(`${shell}: a multi-line script or a trailing comment still closes`, () => {
			expect(shellAfter(shell, "true\ntrue\n")).not.toContain("still-open");
			expect(shellAfter(shell, "true # dev server")).not.toContain(
				"still-open",
			);
		});

		test(`${shell}: set -e in the start script still stops at a failure`, () => {
			const output = shellAfter(shell, "set -e\nfalse\necho ran-on");
			expect(output).not.toContain("ran-on");
			expect(output).toContain("still-open");
		});
	}

	test("fish gets its own grouping", () => {
		expect(closeOnSuccess("bun dev", "/usr/bin/fish")).toBe(
			"begin\nbun dev\nend; and exit",
		);
	});
});
