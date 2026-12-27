import { describe, expect, it } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { writeFileIfChanged } from "./write-file-if-changed";

// No mock.module here on purpose: buildWrapperScript is pure string
// generation, and the behavioral cases below execute the generated script
// with a self-contained fake PATH/home, so the real ./paths module is fine.
const { buildWrapperScript } = await import("./agent-wrappers-common");

/**
 * The launch report waits this long before checking the agent is still
 * alive. Tests that assert the report fired (or didn't) must outlast it.
 */
const REPORT_DELAY_MS = 2000;

interface Scenario {
	root: string;
	supersetHome: string;
	notifyLog: string;
	wrapperPath: string;
}

/**
 * Builds an isolated scenario: a fake agent binary on PATH, a fake
 * notify.sh that records its payload, and a generated wrapper for it.
 */
function setupScenario(binaryBody: string, reportExit = false): Scenario {
	const root = mkdtempSync(path.join(tmpdir(), "wrapper-launch-report-"));
	const binDir = path.join(root, "bin");
	const supersetHome = path.join(root, "superset-home");
	const hooksDir = path.join(supersetHome, "hooks");
	mkdirSync(binDir, { recursive: true });
	mkdirSync(hooksDir, { recursive: true });

	const notifyLog = path.join(root, "notify.log");
	writeFileIfChanged(
		path.join(hooksDir, "notify.sh"),
		`#!/bin/bash\nprintf '%s|%s\\n' "$SUPERSET_AGENT_ID" "$1" >> "${notifyLog}"\n`,
		0o755,
	);
	writeFileIfChanged(
		path.join(binDir, "testagent"),
		`#!/bin/bash\n${binaryBody}\n`,
		0o755,
	);

	const wrapperPath = path.join(root, "wrapper");
	writeFileIfChanged(
		wrapperPath,
		buildWrapperScript("testagent", `exec "$REAL_BIN" "$@"`, {
			agentId: "testagent",
			reportExit,
		}),
		0o755,
	);

	return { root, supersetHome, notifyLog, wrapperPath };
}

async function runWrapper(
	scenario: Scenario,
	args: string[],
	envOverrides: Record<string, string> = {},
): Promise<number> {
	const proc = Bun.spawn({
		cmd: ["bash", scenario.wrapperPath, ...args],
		env: {
			...process.env,
			PATH: `${path.dirname(scenario.wrapperPath)}:${path.join(scenario.root, "bin")}:${process.env.PATH ?? ""}`,
			SUPERSET_TERMINAL_ID: "terminal-test",
			SUPERSET_HOME_DIR: scenario.supersetHome,
			// This test process may itself run under an agent wrapper (a Claude
			// session running `bun test`), whose identity would make every
			// launch look nested.
			SUPERSET_AGENT_ID: "",
			...envOverrides,
		},
		stdout: "ignore",
		stderr: "ignore",
	});
	return proc.exited;
}

function readNotifyLog(scenario: Scenario): string {
	return existsSync(scenario.notifyLog)
		? readFileSync(scenario.notifyLog, "utf-8")
		: "";
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("wrapper launch report", () => {
	it("records the wrapper instance and whether the agent replaces it", async () => {
		const binary = `printf '%s' "$SUPERSET_AGENT_LAUNCH_ID" > "$SUPERSET_HOME_DIR/launch"`;
		const child = setupScenario(binary, true);
		const exec = setupScenario(binary, true);
		await runWrapper(child, ["chat"]);
		await runWrapper(exec, ["--version"]);
		const launch = (scenario: Scenario) =>
			readFileSync(path.join(scenario.supersetHome, "launch"), "utf8");
		expect(launch(child)).toMatch(/^\d+-\d+-child-[a-zA-Z0-9:]+$/);
		expect(launch(exec)).toMatch(/^\d+-\d+-exec-[a-zA-Z0-9:]+$/);
	});

	it("emits SessionStart at launch and skips help/version/fast-exit/non-Paradev runs", async () => {
		// The report is liveness-gated behind a real 2s delay, so run every
		// scenario concurrently to keep the suite fast.
		const longRun = `sleep ${(REPORT_DELAY_MS + 1200) / 1000}`;
		const running = setupScenario(longRun);
		const fastExit = setupScenario("exit 0");
		const helpFlag = setupScenario(longRun);
		const afterDashDash = setupScenario(longRun);
		const outsideSuperset = setupScenario(longRun);

		await Promise.all([
			runWrapper(running, ["chat"]),
			runWrapper(fastExit, []),
			runWrapper(helpFlag, ["--help"]),
			// Tokens past `--` are prompt text, never flags.
			runWrapper(afterDashDash, ["--", "--help"]),
			runWrapper(outsideSuperset, [], {
				SUPERSET_TERMINAL_ID: "",
				SUPERSET_TAB_ID: "",
			}),
		]);
		// The fast-exit wrapper returns immediately; give its (never-firing)
		// report window time to elapse before asserting absence.
		await sleep(REPORT_DELAY_MS + 600);

		expect(readNotifyLog(running)).toContain(
			'testagent|{"hook_event_name":"SessionStart"}',
		);
		expect(readNotifyLog(afterDashDash)).toContain(
			'testagent|{"hook_event_name":"SessionStart"}',
		);
		expect(readNotifyLog(fastExit)).toBe("");
		expect(readNotifyLog(helpFlag)).toBe("");
		expect(readNotifyLog(outsideSuperset)).toBe("");
	}, 15000);

	it("keeps an outer agent's identity and stays silent when launched nested", async () => {
		// Claude's Bash tool running `codex exec`: the terminal's agent is
		// still Claude, so the inner wrapper must neither relabel the process
		// tree nor report a second launch.
		const nested = setupScenario(
			`printf '%s' "$SUPERSET_AGENT_ID" > "$SUPERSET_HOME_DIR/identity"
printf '%s' "$SUPERSET_AGENT_LAUNCH_ID" > "$SUPERSET_HOME_DIR/launch"
printf '%s' "$SUPERSET_AGENT_PROCESS_ID" > "$SUPERSET_HOME_DIR/process"
sleep ${(REPORT_DELAY_MS + 1200) / 1000}`,
		);
		await runWrapper(nested, ["chat"], {
			SUPERSET_AGENT_ID: "claude",
			SUPERSET_AGENT_LAUNCH_ID: "42-123",
		});
		expect(readFileSync(path.join(nested.supersetHome, "launch"), "utf8")).toBe(
			"42-123",
		);
		const processId = readFileSync(
			path.join(nested.supersetHome, "process"),
			"utf8",
		);
		expect(processId).toMatch(/^\d+-\d+-exec-.+$/);
		expect(
			existsSync(path.join(nested.supersetHome, "agent-processes", processId)),
		).toBe(true);

		expect(
			readFileSync(path.join(nested.supersetHome, "identity"), "utf-8"),
		).toBe("claude");
		expect(readNotifyLog(nested)).toBe("");
	}, 15000);

	it("only injects the launch report for wrappers with an agent identity", () => {
		const withAgent = buildWrapperScript("claude", 'exec "$REAL_BIN" "$@"', {
			agentId: "claude",
		});
		const withoutAgent = buildWrapperScript("tool", 'exec "$REAL_BIN" "$@"');

		expect(withAgent).toContain('{"hook_event_name":"SessionStart"}');
		// Must be armed before the agent replaces the shell.
		expect(
			withAgent.indexOf('{"hook_event_name":"SessionStart"}'),
		).toBeLessThan(withAgent.indexOf('exec "$REAL_BIN"'));
		expect(withoutAgent).not.toContain("SessionStart");
	});

	it("reports the exit of a harness that has no session-end hook", async () => {
		const quit = setupScenario("exit 3", true);
		const killed = setupScenario("kill -TERM $$", true);
		const nested = setupScenario("exit 0", true);
		const version = setupScenario("exit 0", true);
		const outsideParadev = setupScenario("exit 0", true);

		const [quitStatus, killedStatus] = await Promise.all([
			runWrapper(quit, ["chat"]),
			runWrapper(killed, ["chat"]),
			runWrapper(nested, ["chat"], { SUPERSET_AGENT_ID: "claude" }),
			runWrapper(version, ["--version"]),
			runWrapper(outsideParadev, ["chat"], { SUPERSET_TERMINAL_ID: "" }),
		]);

		expect(quitStatus).toBe(3);
		expect(readNotifyLog(quit)).toBe(
			'testagent|{"hook_event_name":"SessionEnd"}\n',
		);
		expect(killedStatus).toBe(143);
		expect(readNotifyLog(killed)).toBe("");
		expect(readNotifyLog(nested)).toBe("");
		expect(readNotifyLog(version)).toBe("");
		expect(readNotifyLog(outsideParadev)).toBe("");
	});
});
