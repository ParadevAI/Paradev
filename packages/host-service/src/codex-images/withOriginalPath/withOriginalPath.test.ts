import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import type { Item } from "@superset/chat/protocol";
import sharp from "sharp";
import { compactImage } from "../compactImage";
import { withOriginalPath } from "./withOriginalPath";

let dir: string;
const noise = randomBytes(800 * 600 * 3);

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

async function photo(name: string): Promise<string> {
	const path = join(dir, name);
	const raw = { width: 800, height: 600, channels: 3 as const };
	await mkdir(dirname(path), { recursive: true });
	await sharp(Buffer.from(noise), { raw }).toFile(path);
	return path;
}

async function copyOf(path: string): Promise<string> {
	const copy = await compactImage(path);
	if (!copy) throw new Error("Expected a smaller image");
	return copy.path;
}

describe("withOriginalPath", () => {
	it("shows the user's file for a smaller copy", async () => {
		const path = await photo("photo.png");
		const copy = await copyOf(path);

		expect(withOriginalPath("/repo")(viewed(copy))).toEqual(viewed(path));
	});

	it("finds a copy that Codex names relative to the workspace", async () => {
		const path = await photo("photo.png");
		const copy = relative(tmpdir(), await copyOf(path));

		expect(withOriginalPath(tmpdir())(viewed(copy))).toEqual(viewed(path));
	});

	it("keeps the same image in two folders apart", async () => {
		const [a, b] = [await photo("a/photo.png"), await photo("b/photo.png")];
		const [copyA, copyB] = [await copyOf(a), await copyOf(b)];

		const show = withOriginalPath("/repo");
		expect(show(viewed(copyA))).toEqual(viewed(a));
		expect(show(viewed(copyB))).toEqual(viewed(b));
	});

	it("does not change an item with any other path", () => {
		const item = viewed("/repo/a.png");
		expect(withOriginalPath("/repo")(item)).toBe(item);
	});
});
