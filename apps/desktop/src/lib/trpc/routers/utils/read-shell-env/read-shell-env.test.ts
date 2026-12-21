import { describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseShellEnvOutput, runShellProbe } from "./read-shell-env";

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
		// setsid gives the child a session id equal to its own pid, and a
		// session leader without a controlling terminal cannot take over ours.
		writeFileSync(
			fakeShell,
			[
				"#!/bin/sh",
				'printf "_SHELL_ENV_DELIMITER_PID=%s\\nSID=%s\\n_SHELL_ENV_DELIMITER_" "$$" "$(ps -o sid= -p $$ | tr -d " ")"',
				"",
			].join("\n"),
		);
		chmodSync(fakeShell, 0o755);

		try {
			const env = parseShellEnvOutput(await runShellProbe(fakeShell));
			expect(env.SID).toBe(env.PID);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test("rejects when the shell fails", async () => {
		await expect(runShellProbe("/nonexistent/shell")).rejects.toThrow();
	});
});
