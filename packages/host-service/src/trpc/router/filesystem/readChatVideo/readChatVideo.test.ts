import { afterEach, beforeEach, expect, test } from "bun:test";
import {
	mkdir,
	mkdtemp,
	realpath,
	rename,
	rm,
	symlink,
	utimes,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CHAT_VIDEO_CHUNK_BYTES } from "@superset/shared/media-files";
import { chatVideoInput, readChatVideo } from "./readChatVideo";

let dir: string;
let root: string;
const path = "out/demo.mp4";
beforeEach(async () => {
	dir = await realpath(await mkdtemp(join(tmpdir(), "chat-video-")));
	root = join(dir, "workspace");
	await mkdir(join(root, "out"), { recursive: true });
	await writeFile(join(root, path), "abcdef");
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

async function selected() {
	const file = await readChatVideo(root, { path });
	if (!file) throw new Error("Missing fixture");
	return { path, range: { revision: file.revision, offset: 1, length: 3 } };
}

test("reads only a selected range and rejects a short final chunk", async () => {
	const input = await selected();
	expect((await readChatVideo(root, input))?.content).toBe("YmNk");
	input.range.offset = 4;
	expect(await readChatVideo(root, input)).toBeNull();
});

test("invalid ranges are rejected at the router boundary", () => {
	for (const [offset, length] of [
		[-1, 1],
		[0, 0],
		[0, CHAT_VIDEO_CHUNK_BYTES + 1],
		[0.5, 1],
	]) {
		expect(
			chatVideoInput.safeParse({
				workspaceId: "id",
				path,
				range: { offset, length, revision: "id" },
			}).success,
		).toBe(false);
	}
});

test("refuses a directory replaced by a link, even to the original file", async () => {
	const input = await selected();
	await rename(join(root, "out"), join(dir, "old"));
	await symlink(join(dir, "old"), join(root, "out"), "dir");
	expect(await readChatVideo(root, input)).toBeNull();
	expect(await readChatVideo(root, { path })).toBeNull();
});

test("refuses links, traversal, non-video, empty files and directories", async () => {
	await symlink(join(root, path), join(root, "link.mp4"));
	await writeFile(join(root, "empty.mp4"), "");
	await writeFile(join(root, "note.txt"), "abc");
	await mkdir(join(root, "folder.mp4"));
	for (const source of [
		"link.mp4",
		"empty.mp4",
		"note.txt",
		"folder.mp4",
		"out/../out/demo.mp4",
		"out/%2e%2e/out/demo.mp4",
		join(root, path),
	]) {
		expect(await readChatVideo(root, { path: source })).toBeNull();
	}
});

test("replacing a file with identical size and modification time invalidates playback", async () => {
	const file = join(root, path);
	await utimes(file, 1000, 1000);
	const input = await selected();
	await rename(file, join(root, "old.mp4"));
	await writeFile(file, "ghijkl");
	await utimes(file, 1000, 1000);
	expect(await readChatVideo(root, input)).toBeNull();
});
