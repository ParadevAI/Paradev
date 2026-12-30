import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomBytes } from "node:crypto";
import {
	mkdtemp,
	readFile,
	rm,
	stat,
	utimes,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { compactImage } from "./compactImage";

let dir: string;

beforeAll(async () => {
	dir = await mkdtemp(join(tmpdir(), "compact-image-test-"));
});

afterAll(() => rm(dir, { recursive: true, force: true }));

async function image(
	name: string,
	{ width, height }: { width: number; height: number },
	content: "noise" | "plain" = "noise",
): Promise<string> {
	const path = join(dir, name);
	const source =
		content === "noise"
			? sharp(randomBytes(width * height * 3), {
					raw: { width, height, channels: 3 },
				})
			: sharp({ create: { width, height, channels: 3, background: "#468" } });
	await source.toFile(path);
	return path;
}

describe("compactImage", () => {
	it("keeps an image inside both limits as it is", async () => {
		const path = await image("small.png", { width: 300, height: 300 });
		expect(await compactImage(path)).toBeNull();
	});

	it("makes a heavy image a JPEG at the same pixel size", async () => {
		const path = await image("heavy.png", { width: 600, height: 400 });
		const original = await readFile(path);

		const compact = await compactImage(path);
		if (!compact) throw new Error("Expected a smaller image");

		expect(compact.mimeType).toBe("image/jpeg");
		expect(compact.bytes.length).toBeLessThanOrEqual(512_000);
		expect(await sharp(compact.path).metadata()).toMatchObject({
			format: "jpeg",
			width: 600,
			height: 400,
		});
		expect(await readFile(path)).toEqual(original);
	});

	it("lowers the JPEG quality until the image fits", async () => {
		const compact = await compactImage(
			await image("photo.png", { width: 1400, height: 1000 }),
		);
		expect(compact?.bytes.length).toBeLessThanOrEqual(512_000);
		expect(compact?.bytes.length).toBeGreaterThan(450_000);
	});

	it.each([
		"png",
		"jpeg",
		"webp",
	])("reduces a wide %s to 2000 px and keeps its format", async (format) => {
		const compact = await compactImage(
			await image(`wide.${format}`, { width: 3000, height: 600 }, "plain"),
		);
		expect(compact?.mimeType).toBe(`image/${format}`);
		expect(await sharp(compact?.bytes).metadata()).toMatchObject({
			width: 2000,
			height: 400,
		});
	});

	it("puts transparent areas on black in a JPEG, as Claude Code does", async () => {
		const [width, height] = [600, 400];
		const pixels = randomBytes(width * height * 4);
		for (let i = 0; i < 20 * width * 4; i++) {
			pixels[i] = i % 4 === 3 ? 0 : 255;
		}
		const path = join(dir, "clear.png");
		await sharp(pixels, { raw: { width, height, channels: 4 } }).toFile(path);

		const compact = await compactImage(path);
		expect(compact?.mimeType).toBe("image/jpeg");
		const top = await sharp(compact?.bytes)
			.extract({ left: 0, top: 0, width, height: 8 })
			.raw()
			.toBuffer();
		expect(Math.max(...top)).toBeLessThan(5);
	});

	it("makes a copy of a file with a very long name", async () => {
		const path = await image(`${"n".repeat(250)}.png`, {
			width: 600,
			height: 400,
		});
		expect(
			(await stat((await compactImage(path))?.path ?? "")).size,
		).toBeGreaterThan(0);
	});

	it("removes copies that are a day old", async () => {
		const path = await image("old.png", { width: 600, height: 400 });
		const old = await compactImage(path);
		if (!old) throw new Error("Expected a smaller image");
		const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
		await utimes(old.path, twoDaysAgo, twoDaysAgo);

		const next = await compactImage(
			await image("new.png", { width: 600, height: 400 }),
		);

		await expect(stat(old.path)).rejects.toThrow();
		expect((await stat(next?.path ?? "")).size).toBeGreaterThan(0);
	});

	it("rejects a file that is not an image", async () => {
		const path = join(dir, "text.png");
		await writeFile(path, "not an image");
		await expect(compactImage(path)).rejects.toThrow();
	});
});
