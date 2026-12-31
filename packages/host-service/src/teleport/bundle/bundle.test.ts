import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import {
	assertPlainEntries,
	gunzipBounded,
	packStage,
	putBundle,
} from "./bundle";

describe("gunzipBounded", () => {
	let root: string;

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "teleport-bundle-"));
	});
	afterEach(() => rmSync(root, { recursive: true, force: true }));

	test("rejects a compressible session that would be too large to unpack", async () => {
		const manifest = {
			version: 1 as const,
			harnessSessionId: "agent",
			sourceCwd: "/src",
			sourceDir: "/agent",
		};
		writeFileSync(join(root, "session"), Buffer.alloc(64 * 1024));
		await expect(packStage(manifest, root, 32768)).rejects.toThrow("too large");
		const packed = await packStage(manifest, root);
		expect(packed.size).toBeLessThan(32768);
	});
	test("unzips within the bound and fails past it", async () => {
		const archive = join(root, "a.gz");
		writeFileSync(archive, gzipSync(Buffer.alloc(10_000)));

		await gunzipBounded(archive, join(root, "ok.tar"), 10_000);
		expect(readFileSync(join(root, "ok.tar")).length).toBe(10_000);

		await expect(
			gunzipBounded(archive, join(root, "big.tar"), 1_000),
		).rejects.toThrow("too large");
	});

	test("unpacks only files and folders", async () => {
		const stage = join(root, "stage");
		mkdirSync(join(stage, "session"), { recursive: true });
		writeFileSync(join(stage, "session", "s.jsonl"), "{}");
		const plain = join(root, "plain.tar");
		execFileSync("tar", ["-cf", plain, "-C", stage, "."]);
		await assertPlainEntries(plain);

		symlinkSync(tmpdir(), join(stage, "session", "home"));
		const linked = join(root, "linked.tar");
		execFileSync("tar", ["-cf", linked, "-C", stage, "."]);
		await expect(assertPlainEntries(linked)).rejects.toThrow("will not unpack");
	});

	test("refuses entries named outside the stage", async () => {
		const stage = join(root, "stage");
		mkdirSync(join(stage, "session"), { recursive: true });
		const file = join(stage, "session", "s.jsonl");
		writeFileSync(file, "{}");

		const parent = join(root, "parent.tar");
		execFileSync("tar", [
			"-cPf",
			parent,
			"-C",
			join(stage, "session"),
			"../session/s.jsonl",
		]);
		await expect(assertPlainEntries(parent)).rejects.toThrow("will not unpack");

		const absolute = join(root, "absolute.tar");
		execFileSync("tar", ["-cPf", absolute, file]);
		await expect(assertPlainEntries(absolute)).rejects.toThrow(
			"will not unpack",
		);
	});
});

describe("putBundle", () => {
	test("gives up on an upload the server never answers", async () => {
		const server = Bun.serve({
			port: 0,
			fetch: () => new Promise<Response>(() => {}),
		});
		try {
			await expect(
				putBundle(
					{ url: `http://127.0.0.1:${server.port}/`, headers: {} },
					Buffer.from("bundle") as Buffer<ArrayBuffer>,
					50,
				),
			).rejects.toThrow();
		} finally {
			server.stop(true);
		}
	});
});
