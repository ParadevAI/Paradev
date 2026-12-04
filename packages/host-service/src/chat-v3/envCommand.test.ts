import { describe, expect, it } from "bun:test";
import { tmpdir } from "node:os";
import { parseEnvOutput, runEnvCommand } from "./envCommand";

const env = { PATH: process.env.PATH ?? "/usr/bin:/bin" };

describe("parseEnvOutput", () => {
	it("reads KEY=value lines and skips the rest", () => {
		expect(
			parseEnvOutput(
				[
					"FOO_TOKEN=abc=def",
					"export BAR='quoted value'",
					'BAZ=""',
					"# comment",
					"not an assignment",
					"1BAD=x",
				].join("\n"),
			),
		).toEqual({ FOO_TOKEN: "abc=def", BAR: "quoted value", BAZ: "" });
	});
});

describe("runEnvCommand", () => {
	it("runs the command in the cwd with the given env", async () => {
		const result = await runEnvCommand({
			command: 'echo "FROM_BASE=$BASE_VALUE"; echo "CWD=$(pwd)"',
			cwd: tmpdir(),
			env: { ...env, BASE_VALUE: "base" },
		});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.env.FROM_BASE).toBe("base");
		expect(result.env.CWD).toBeTruthy();
	});

	it("reports a non-zero exit without its output", async () => {
		const result = await runEnvCommand({
			command: "echo SECRET=leaked; exit 3",
			cwd: tmpdir(),
			env,
		});
		expect(result).toEqual({ ok: false, reason: "exited with code 3" });
	});

	it("stops a command that runs past the timeout", async () => {
		const result = await runEnvCommand({
			command: "sleep 5 & wait",
			cwd: tmpdir(),
			env,
			timeoutMs: 50,
		});
		expect(result).toEqual({ ok: false, reason: "timed out after 50 ms" });
	});
});
