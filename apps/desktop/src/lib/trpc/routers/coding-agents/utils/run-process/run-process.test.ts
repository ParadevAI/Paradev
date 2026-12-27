import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runProcess } from "./run-process";

describe("runProcess", () => {
	test("kills the child when the install is cancelled", async () => {
		const controller = new AbortController();
		const started = Date.now();
		const result = runProcess("/bin/sleep", ["5"], {
			env: { PATH: "/bin:/usr/bin" },
			timeoutMs: 10_000,
			signal: controller.signal,
		});
		controller.abort();
		expect((await result).code).toBeNull();
		expect(Date.now() - started).toBeLessThan(2_000);
	});

	test.skipIf(process.platform === "win32")(
		"kills what the child started too",
		async () => {
			const ready = join(mkdtempSync(join(tmpdir(), "run-process-")), "ready");
			execFileSync("/usr/bin/mkfifo", [ready]);
			const controller = new AbortController();
			// The grandchild holds the child's stdout, so the run settles only once it is dead.
			const result = runProcess(
				"/bin/sh",
				["-c", `/bin/sleep 30 & echo > "${ready}"; wait`],
				{
					env: { PATH: "/bin:/usr/bin" },
					timeoutMs: 10_000,
					signal: controller.signal,
				},
			);
			await readFile(ready);
			controller.abort();
			expect((await result).code).toBeNull();
		},
	);
});
