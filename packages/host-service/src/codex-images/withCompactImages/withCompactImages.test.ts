import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AttachmentPart } from "@superset/chat-runtime";
import sharp from "sharp";
import { withCompactImages } from "./withCompactImages";

let dir: string;
const part = { type: "attachment", name: "a.png" } as AttachmentPart;

beforeAll(async () => {
	dir = await mkdtemp(join(tmpdir(), "with-compact-images-test-"));
});

afterAll(() => rm(dir, { recursive: true, force: true }));

describe("withCompactImages", () => {
	it("gives the smaller image as both a path and data", async () => {
		const path = join(dir, "photo.png");
		const raw = { width: 800, height: 600, channels: 3 as const };
		await sharp(randomBytes(800 * 600 * 3), { raw })
			.png()
			.toFile(path);

		const image = await withCompactImages(async () => ({
			path,
			mimeType: "image/png",
			data: "original",
		}))(part);
		if (!image) throw new Error("Expected an image");

		expect(image.path).not.toBe(path);
		expect(image.mimeType).toBe("image/jpeg");
		expect(image.data).toBe((await readFile(image.path)).toString("base64"));
	});

	it("gives the original when the image cannot be read", async () => {
		const path = join(dir, "broken.png");
		await writeFile(path, "x".repeat(1024 * 1024 + 1));
		const original = { path, mimeType: "image/png", data: "original" };
		expect(await withCompactImages(async () => original)(part)).toBe(original);
	});

	it("does not touch other files", async () => {
		const original = { path: "/no/file", mimeType: "text/plain", data: "" };
		expect(await withCompactImages(async () => original)(part)).toBe(original);
	});
});
