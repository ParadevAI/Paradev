import { afterEach, beforeEach, expect, test } from "bun:test";
import {
	mkdir,
	mkdtemp,
	rm,
	symlink,
	truncate,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAX_THUMBNAIL_BYTES } from "@superset/shared/attachment-limits";
import { readChatImage } from "./readChatImage";

let dir: string;
let root: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "chat-image-"));
	root = join(dir, "workspace");
	await mkdir(root);
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

test("reads a workspace image, including ignored files", async () => {
	const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
	await writeFile(join(root, ".gitignore"), "*.png");
	await writeFile(join(root, "a b.png"), bytes);
	expect(await readChatImage(root, "a%20b.png")).toBe(bytes.toString("base64"));
});

test("refuses traversal and symlinks in any segment", async () => {
	const outside = join(dir, "outside.png");
	await writeFile(outside, "private");
	await symlink(outside, join(root, "link.png"));
	await symlink(dir, join(root, "parent"), "dir");
	for (const source of [
		"../outside.png",
		"%2e%2e/outside.png",
		outside,
		"link.png",
		"parent/outside.png",
	])
		expect(await readChatImage(root, source)).toBeNull();
});

test("missing, empty, non-file and oversized sources have no preview", async () => {
	await mkdir(join(root, "folder.png"));
	const file = join(root, "large.png");
	await writeFile(file, "");
	for (const source of ["missing.png", "folder.png", "large.png"])
		expect(await readChatImage(root, source)).toBeNull();
	await truncate(file, MAX_THUMBNAIL_BYTES + 1);
	expect(await readChatImage(root, "large.png")).toBeNull();
});
