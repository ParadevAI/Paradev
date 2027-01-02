import { afterEach, beforeEach, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { userContentSchema } from "@superset/chat/protocol";
import sharp from "sharp";
import { z } from "zod";
import { resolveAttachmentPath } from "../trpc/router/attachments/storage";
import { replayInlineImage } from "./replayInlineImage";

const data =
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
const link = `[@image](data:image/png;base64,${data})`;
let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "replay-image-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it.each([
	"png",
	"jpeg",
	"gif",
	"webp",
] as const)("restores the same readable %s attachment across resumes", async (format) => {
	const bytes = await sharp({
		create: { width: 4, height: 3, channels: 3, background: "blue" },
	})
		.toFormat(format)
		.toBuffer();
	const mimeType = `image/${format}`;
	const text = `[@image](data:${mimeType};base64,${bytes.toString("base64")})`;
	const image = replayInlineImage(text, 0, dir);
	expect(userContentSchema.parse(image)).toMatchObject({
		type: "attachment",
		mimeType,
		sizeBytes: bytes.length,
	});
	const id = z.uuid().parse(image?.attachmentId);
	const stored = resolveAttachmentPath(id, dir);
	if (!stored) throw new Error("Missing attachment");
	expect(readFileSync(stored.path)).toEqual(bytes);
	expect(replayInlineImage(text, 0, dir)).toEqual(image);
});

it("keeps repeated copies of the same image distinct within a prompt", () => {
	const first = z.uuid().parse(replayInlineImage(link, 1, dir)?.attachmentId);
	const second = z.uuid().parse(replayInlineImage(link, 2, dir)?.attachmentId);
	expect(first).not.toEqual(second);
});

it.each([
	[8193, 1],
	[4001, 4000],
])("leaves an oversized %i by %i image as text", (width, height) => {
	const bytes = Buffer.from(data, "base64");
	bytes.writeUInt32BE(width, 16);
	bytes.writeUInt32BE(height, 20);
	expect(
		replayInlineImage(link.replace(data, bytes.toString("base64")), 0, dir),
	).toBeNull();
});

it("leaves prose, other links and malformed images alone", () => {
	for (const text of [
		`Example: ${link}`,
		"[@image](https://example.com/shot.png)",
		"[@image](data:text/html;base64,AQID)",
		"[@image](data:image/png;base64,??)",
		"[@image](data:image/png;base64,A)",
		"[@image](data:image/png;base64,AQID)",
		"[@image](data:image/png;base64,iVBORw0KGgo=)",
		link.replace("image/png", "image/gif"),
	]) {
		expect(replayInlineImage(text, 0, dir)).toBeNull();
	}
});
