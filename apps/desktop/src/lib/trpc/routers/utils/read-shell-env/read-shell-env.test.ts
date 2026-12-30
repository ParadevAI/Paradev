import { describe, expect, test } from "bun:test";
import {
	chmodSync,
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import {
	parseShellEnvOutput,
	readShellEnv,
	runShellProbe,
} from "./read-shell-env";

function fakeShell(dir: string, lines: string[]): string {
	const file = path.join(dir, "fake-shell");
	writeFileSync(file, ["#!/bin/sh", ...lines, ""].join("\n"));
	chmodSync(file, 0o755);
	return file;
}

function isAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

async function waitFor(check: () => boolean, timeoutMs = 3_000) {
	const deadline = Date.now() + timeoutMs;
	while (!check()) {
		if (Date.now() > deadline) throw new Error("timed out waiting");
		await new Promise((resolve) => setTimeout(resolve, 20));
	}
}

describe("parseShellEnvOutput", () => {
	test("reads the env between the delimiters and drops rc-file noise", () => {
		const stdout = [
			"\x1b[32mwelcome from .bashrc\x1b[0m",
			"_SHELL_ENV_DELIMITER_PATH=/usr/bin:/bin",
			"TOKEN=a=b",
			"COLOR=\x1b[1mbold\x1b[0m",
			"_SHELL_ENV_DELIMITER_goodbye",
		].join("\n");

		expect(parseShellEnvOutput(stdout)).toEqual({
			PATH: "/usr/bin:/bin",
			TOKEN: "a=b",
			COLOR: "bold",
		});
	});

	test("throws when the shell printed no delimiter", () => {
		expect(() => parseShellEnvOutput("bash: command not found")).toThrow();
	});
});

describe.skipIf(process.platform === "win32")("runShellProbe", () => {
	test("runs the shell in its own session, away from our terminal", async () => {
		const dir = mkdtempSync(path.join(os.tmpdir(), "read-shell-env-"));
		const fakeShell = path.join(dir, "fake-shell");
		// setsid makes the child the leader of a new session and of a new
		// process group, so both ids equal its pid. `pgid` is a ps keyword on
		// Linux and macOS; `sid` is Linux-only, so it is checked only there.
		writeFileSync(
			fakeShell,
			[
				"#!/bin/sh",
				'pgid=$(ps -o pgid= -p $$ | tr -d " ")',
				'sid=$(ps -o sid= -p $$ 2>/dev/null | tr -d " ")',
				'printf "_SHELL_ENV_DELIMITER_PID=%s\\nPGID=%s\\nSID=%s\\n_SHELL_ENV_DELIMITER_" "$$" "$pgid" "$sid"',
				"",
			].join("\n"),
		);
		chmodSync(fakeShell, 0o755);

		try {
			const env = parseShellEnvOutput(await runShellProbe(fakeShell));
			expect(env.PID).toMatch(/^\d+$/);
			expect(env.PGID).toBe(env.PID);
			if (process.platform === "linux") expect(env.SID).toBe(env.PID);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test("kills the probe's group when its output passes the cap", async () => {
		const dir = mkdtempSync(path.join(os.tmpdir(), "read-shell-env-"));
		const pidFile = path.join(dir, "pid");
		// The background child stands in for a daemon an rc file starts.
		const shell = fakeShell(dir, [
			`sleep 30 & echo $! > "${pidFile}"`,
			"while :; do echo 0123456789abcdef; done",
		]);

		try {
			await expect(
				runShellProbe(shell, process.env, { maxOutputBytes: 4096 }),
			).rejects.toThrow("printed more than 4096 bytes");
			const daemon = Number(readFileSync(pidFile, "utf8"));
			await waitFor(() => !isAlive(daemon));
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test("kills the probe's group when the signal aborts", async () => {
		const dir = mkdtempSync(path.join(os.tmpdir(), "read-shell-env-"));
		const pidFile = path.join(dir, "pid");
		const shell = fakeShell(dir, [`sleep 30 & echo $! > "${pidFile}"`, "wait"]);
		const controller = new AbortController();

		try {
			const probe = runShellProbe(shell, process.env, {
				signal: controller.signal,
			});
			await waitFor(
				() =>
					existsSync(pidFile) && readFileSync(pidFile, "utf8").trim() !== "",
			);
			controller.abort(new Error("timed out"));
			await expect(probe).rejects.toThrow("timed out");
			const daemon = Number(readFileSync(pidFile, "utf8"));
			await waitFor(() => !isAlive(daemon));
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test("drops its app-exit handler once the probe settles", async () => {
		const dir = mkdtempSync(path.join(os.tmpdir(), "read-shell-env-"));
		const shell = fakeShell(dir, [
			'printf "_SHELL_ENV_DELIMITER_A=1\\n_SHELL_ENV_DELIMITER_"',
		]);
		const before = process.listenerCount("exit");

		try {
			const probe = runShellProbe(shell);
			expect(process.listenerCount("exit")).toBe(before + 1);
			await probe;
			expect(process.listenerCount("exit")).toBe(before);
			await expect(runShellProbe("/nonexistent/shell")).rejects.toThrow();
			expect(process.listenerCount("exit")).toBe(before);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test("readShellEnv skips the probe when the signal already aborted", async () => {
		const controller = new AbortController();
		controller.abort(new Error("timed out"));
		await expect(
			readShellEnv(process.env, { signal: controller.signal }),
		).rejects.toThrow("timed out");
	});

	test("rejects when the shell fails", async () => {
		await expect(runShellProbe("/nonexistent/shell")).rejects.toThrow();
	});
});
