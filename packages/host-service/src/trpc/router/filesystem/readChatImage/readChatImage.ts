import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { join } from "node:path";
import { chatImagePath } from "@superset/chat/core";
import { MAX_THUMBNAIL_BYTES } from "@superset/shared/attachment-limits";
import { isPathWithinRoot } from "@superset/workspace-fs/host";

export async function readChatImage(
	root: string,
	source: string,
): Promise<string | null> {
	const path = chatImagePath(source);
	if (!path) return null;
	try {
		const base = await realpath(root);
		let target = base;
		for (const segment of path.split("/")) {
			target = join(target, segment);
			if ((await lstat(target)).isSymbolicLink()) return null;
		}
		const resolved = await realpath(target);
		if (!isPathWithinRoot(base, resolved)) return null;
		const file = await open(
			resolved,
			constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW,
		);
		try {
			const stat = await file.stat();
			if (!stat.isFile() || !stat.size || stat.size > MAX_THUMBNAIL_BYTES)
				return null;
			const bytes = Buffer.alloc(stat.size);
			const { bytesRead } = await file.read(bytes);
			return bytesRead === stat.size ? bytes.toString("base64") : null;
		} finally {
			await file.close();
		}
	} catch {
		return null;
	}
}
