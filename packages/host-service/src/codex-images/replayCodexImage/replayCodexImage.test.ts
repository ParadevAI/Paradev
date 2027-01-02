import { afterEach, beforeEach, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { userContentSchema } from "@superset/chat/protocol";
import { z } from "zod";
import { resolveAttachmentPath } from "../../trpc/router/attachments/storage";
import { replayCodexImage } from "./replayCodexImage";

const data =
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
const link = `[@image](data:image/png;base64,${data})`;
let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "replay-image-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it("restores the same readable attachment across Codex resumes", () => {
	const image = replayCodexImage(link, dir);
	expect(userContentSchema.parse(image)).toMatchObject({
		type: "attachment",
		mimeType: "image/png",
		sizeBytes: Buffer.byteLength(data, "base64"),
	});
	const id = z.uuid().parse(image?.attachmentId);
	const stored = resolveAttachmentPath(id, dir);
	if (!stored) throw new Error("Missing attachment");
	expect(readFileSync(stored.path, "base64")).toBe(data);
	expect(replayCodexImage(link, dir)).toEqual(image);
});

it("leaves prose, other links and malformed images alone", () => {
	for (const text of [
		`Example: ${link}`,
		"[@image](https://example.com/shot.png)",
		"[@image](data:text/html;base64,AQID)",
		"[@image](data:image/png;base64,??)",
		"[@image](data:image/png;base64,A)",
	]) {
		expect(replayCodexImage(text, dir)).toBeNull();
	}
});
