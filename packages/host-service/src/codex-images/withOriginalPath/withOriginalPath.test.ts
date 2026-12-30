import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Item } from "@superset/chat/protocol";
import sharp from "sharp";
import { compactImage } from "../compactImage";
import { withOriginalPath } from "./withOriginalPath";

let dir: string;

beforeAll(async () => {
	dir = await mkdtemp(join(tmpdir(), "with-original-path-test-"));
});

afterAll(() => rm(dir, { recursive: true, force: true }));

function viewed(path: string): Item {
	return {
		id: "view",
		kind: "tool_call",
		title: `View Image ${path}`,
		toolKind: "read",
		toolName: "imageView",
		status: "completed",
		content: [],
		startedAtMs: 0,
		locations: [{ path }],
		rawInput: { path },
	};
}

describe("withOriginalPath", () => {
	it("shows the user's file for a smaller copy", async () => {
		const path = join(dir, "photo.png");
		const raw = { width: 800, height: 600, channels: 3 as const };
		await sharp(randomBytes(800 * 600 * 3), { raw }).toFile(path);
		const copy = await compactImage(path);
		if (!copy) throw new Error("Expected a smaller image");

		expect(withOriginalPath(viewed(copy.path))).toEqual(viewed(path));
	});

	it("does not change an item with any other path", () => {
		const item = viewed("/repo/a.png");
		expect(withOriginalPath(item)).toBe(item);
	});
});
