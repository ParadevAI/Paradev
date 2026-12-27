import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("close drains queued history in order and rejects later writes", () => {
	const home = mkdtempSync(join(tmpdir(), "terminal-history-"));
	try {
		const script = `
			import { HistoryWriter } from "./terminal-history.ts";
			const writer = new HistoryWriter("ws", "pane", "/test", 80, 24);
			await writer.init();
			writer.write("a".repeat(128 * 1024));
			writer.write("b".repeat(96 * 1024));
			writer.write("tail");
			const closing = writer.close(23);
			writer.write("late");
			await closing;
		`;
		const result = Bun.spawnSync(
			["node", "--import", "tsx", "--input-type=module", "-e", script],
			{
				cwd: import.meta.dir,
				env: {
					...process.env,
					SUPERSET_HOME_DIR: home,
					PARADEV_HOME_DIR: home,
				},
				timeout: 3000,
			},
		);
		expect(result.exitedDueToTimeout).toBe(false);
		expect(result.exitCode, result.stderr.toString()).toBe(0);

		const dir = join(home, "terminal-history", "ws", "pane");
		expect(readFileSync(join(dir, "scrollback.bin"), "utf8")).toBe(
			`${"a".repeat(128 * 1024)}${"b".repeat(96 * 1024)}tail`,
		);
		expect(
			JSON.parse(readFileSync(join(dir, "meta.json"), "utf8")),
		).toMatchObject({
			endedAt: expect.any(String),
			exitCode: 23,
		});
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});
