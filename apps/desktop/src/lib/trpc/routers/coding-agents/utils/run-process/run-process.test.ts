import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runProcess } from "./run-process";

function isAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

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
			const pidFile = join(mkdtempSync(join(tmpdir(), "run-process-")), "pid");
			const controller = new AbortController();
			const result = runProcess(
				"/bin/sh",
				["-c", `/bin/sleep 30 & echo $! > "${pidFile}"; wait`],
				{
					env: { PATH: "/bin:/usr/bin" },
					timeoutMs: 10_000,
					signal: controller.signal,
				},
			);
			while (!existsSync(pidFile) || !readFileSync(pidFile, "utf8").trim()) {
				await Bun.sleep(10);
			}
			const grandchild = Number(readFileSync(pidFile, "utf8"));
			controller.abort();
			await result;
			await Bun.sleep(50);
			expect(isAlive(grandchild)).toBe(false);
		},
	);
});
