import { type BigIntStats, constants } from "node:fs";
import { open } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { chatWorkspacePath } from "@superset/chat/core";
import {
	CHAT_VIDEO_CHUNK_BYTES,
	isVideoFile,
} from "@superset/shared/media-files";
import { z } from "zod";

export const chatVideoInput = z.object({
	workspaceId: z.string(),
	path: z.string().min(1).max(4096),
	range: z
		.object({
			revision: z.string().min(1).max(256),
			offset: z.number().int().nonnegative().safe(),
			length: z.number().int().positive().max(CHAT_VIDEO_CHUNK_BYTES),
		})
		.optional(),
});

const READ = constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW;
// Darwin's O_NOFOLLOW_ANY checks every component in the kernel. Node exposes only O_NOFOLLOW.
const DARWIN_NOFOLLOW_ANY = 0x20000000;

async function openConfined(root: string, path: string) {
	if (process.platform === "darwin")
		return open(
			join(root, path),
			constants.O_RDONLY | constants.O_NONBLOCK | DARWIN_NOFOLLOW_ANY,
		);
	if (process.platform !== "linux") return null;
	const segments = path.split("/");
	const name = segments.pop();
	if (!name) return null;
	const flags = READ | constants.O_DIRECTORY;
	let directory = await open(root, flags);
	try {
		// Pin each parent while resolving its child, even if a directory is renamed.
		for (const segment of segments) {
			const parent = directory;
			directory = await open(`/proc/self/fd/${parent.fd}/${segment}`, flags);
			await parent.close();
		}
		return await open(`/proc/self/fd/${directory.fd}/${name}`, READ);
	} finally {
		await directory.close();
	}
}

function revision(stat: BigIntStats) {
	return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":");
}

export async function readChatVideo(
	root: string,
	{ path, range }: Pick<z.infer<typeof chatVideoInput>, "path" | "range">,
) {
	if (!isAbsolute(root) || path.split("/").length > 64 || !isVideoFile(path))
		return null;
	try {
		if (chatWorkspacePath(encodeURIComponent(path)) !== path) return null;
		const file = await openConfined(root, path);
		if (!file) return null;
		try {
			const stat = await file.stat({ bigint: true });
			const size = Number(stat.size);
			if (!stat.isFile() || !Number.isSafeInteger(size) || size <= 0)
				return null;
			const version = revision(stat);
			if (!range) return { size, revision: version, content: null };
			if (range.revision !== version || range.offset > size - range.length)
				return null;
			const bytes = Buffer.alloc(range.length);
			const { bytesRead } = await file.read(
				bytes,
				0,
				range.length,
				range.offset,
			);
			if (
				bytesRead !== range.length ||
				revision(await file.stat({ bigint: true })) !== version
			)
				return null;
			return { size, revision: version, content: bytes.toString("base64") };
		} finally {
			await file.close();
		}
	} catch {
		return null;
	}
}
