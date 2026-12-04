import { describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnvOutput, runEnvCommand } from "./envCommand";

const env = { PATH: process.env.PATH ?? "/usr/bin:/bin" };

function isRunning(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

async function waitUntilStopped(pid: number): Promise<boolean> {
	for (let attempt = 0; attempt < 50; attempt++) {
		if (!isRunning(pid)) return true;
		await Bun.sleep(10);
	}
	return false;
}

describe("parseEnvOutput", () => {
	it("reads KEY=value lines and skips the rest", () => {
		expect(
			parseEnvOutput(
				[
					"FOO_TOKEN=abc=def",
					"export BAR='quoted value'",
					"TRAILING=keep  ",
					"NUL_BYTE=a\0b",
					'BAZ=""',
					"# comment",
					"not an assignment",
					"1BAD=x",
				].join("\n"),
			),
		).toEqual({
			FOO_TOKEN: "abc=def",
			BAR: "quoted value",
			TRAILING: "keep  ",
			BAZ: "",
		});
	});
});

describe.skipIf(process.platform === "win32")("runEnvCommand", () => {
	it("runs the command in the cwd with the given env", async () => {
		const cwd = realpathSync(mkdtempSync(join(tmpdir(), "env-command-")));
		const result = await runEnvCommand({
			command: 'echo "FROM_BASE=$BASE_VALUE"; echo "CWD=$(pwd -P)"',
			cwd,
			env: { ...env, BASE_VALUE: "base" },
		});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.env.FROM_BASE).toBe("base");
		expect(result.env.CWD).toBe(cwd);
	});

	it("reports a non-zero exit without its output", async () => {
		const result = await runEnvCommand({
			command: "echo SECRET=leaked; exit 3",
			cwd: tmpdir(),
			env,
		});
		expect(result).toEqual({ ok: false, reason: "exited with code 3" });
	});

	it("stops the command and its children when it runs past the timeout", async () => {
		const cwd = mkdtempSync(join(tmpdir(), "env-command-"));
		const result = await runEnvCommand({
			command: "sleep 5 & echo $! > child.pid; wait",
			cwd,
			env,
			timeoutMs: 100,
		});
		expect(result).toEqual({ ok: false, reason: "timed out after 100 ms" });
		const childPid = Number(readFileSync(join(cwd, "child.pid"), "utf8"));
		const stopped = await waitUntilStopped(childPid);
		if (!stopped) process.kill(childPid, "SIGKILL");
		expect(stopped).toBe(true);
	});
});
