import { afterAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { downloadVerified, type ExpectedDigest } from "./download-verified";

const dir = mkdtempSync(path.join(os.tmpdir(), "download-verified-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const chunk = new TextEncoder().encode("partial");
const digest: ExpectedDigest = {
	algorithm: "sha256",
	encoding: "hex",
	value: createHash("sha256").update("whole file").digest("hex"),
};

describe("downloadVerified", () => {
	test("a download that breaks halfway leaves no partial file", async () => {
		const destPath = path.join(dir, "broken.zip");
		let pulls = 0;
		const body = new ReadableStream<Uint8Array>(
			{
				pull(controller) {
					if (pulls++ === 0) controller.enqueue(chunk);
					else controller.error(new Error("connection reset"));
				},
			},
			{ highWaterMark: 0 },
		);

		await expect(
			downloadVerified({
				fetch: async () => new Response(body),
				url: "https://example.invalid/tool.zip",
				destPath,
				digest,
			}),
		).rejects.toMatchObject({ reason: "download" });
		expect(existsSync(destPath)).toBe(false);
	});
});
