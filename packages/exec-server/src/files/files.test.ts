import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileAt } from "./files";

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "exec-files-"));
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

describe("readFileAt", () => {
	it("reads a file within the limit", async () => {
		writeFileSync(join(dir, "a.txt"), "hi");
		const read = await readFileAt({ path: join(dir, "a.txt"), maxBytes: 2 });
		expect(Buffer.from(read.base64, "base64").toString()).toBe("hi");
		expect(read.size).toBe(2);
	});

	it("refuses a file that is larger than its size said", async () => {
		const fifo = join(dir, "grows");
		spawnSync("mkfifo", [fifo]);
		const writer = spawn("sh", ["-c", `printf abcdef > '${fifo}'`]);
		try {
			await expect(
				readFileAt({ path: fifo, maxBytes: 2 }),
			).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
		} finally {
			writer.kill();
		}
	});
});
