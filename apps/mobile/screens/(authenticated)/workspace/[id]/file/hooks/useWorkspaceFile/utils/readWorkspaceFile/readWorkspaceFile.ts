import { MAX_THUMBNAIL_BYTES } from "@superset/shared/attachment-limits";
import {
	BINARY_SNIFF_BYTES,
	getFileExtension,
	RASTER_IMAGE_EXTENSIONS,
} from "@superset/shared/media-files";

/** The code view draws every line at once. */
const MAX_TEXT_BYTES = 256 * 1024;

interface ReadResult {
	content: string;
	exceededLimit: boolean;
}

export interface FileHost {
	stat: (
		path: string,
	) => Promise<{ resolvedPath: string; isDirectory: boolean } | null>;
	/** The file a shortened path most plausibly means. */
	resolveFile: (reference: string) => Promise<{ resolvedPath: string } | null>;
	readText: (absolutePath: string, maxBytes: number) => Promise<ReadResult>;
	readBase64: (absolutePath: string, maxBytes: number) => Promise<ReadResult>;
}

export type WorkspaceFile =
	| { kind: "missing" }
	| { kind: "folder" | "binary" | "too-large"; path: string }
	| { kind: "text"; path: string; contents: string }
	| { kind: "image"; path: string; base64: string };

function relativeTo(root: string, absolutePath: string): string {
	const prefix = root.replace(/[\\/]$/, "");
	return absolutePath.startsWith(prefix) &&
		/^[\\/]/.test(absolutePath.slice(prefix.length))
		? absolutePath.slice(prefix.length + 1)
		: absolutePath;
}

/** Finds the file an agent named, as desktop does, and reads it. */
export async function readWorkspaceFile(
	reference: string,
	{ host, worktreePath }: { host: FileHost; worktreePath: string },
): Promise<WorkspaceFile> {
	const exact = await host.stat(reference);
	const located =
		exact ?? (await host.resolveFile(reference).catch(() => null));
	if (!located) return { kind: "missing" };
	const { resolvedPath } = located;
	const path = relativeTo(worktreePath, resolvedPath);
	if (exact?.isDirectory) return { kind: "folder", path };

	if (RASTER_IMAGE_EXTENSIONS.has(getFileExtension(resolvedPath))) {
		const image = await host.readBase64(resolvedPath, MAX_THUMBNAIL_BYTES);
		return image.exceededLimit
			? { kind: "too-large", path }
			: { kind: "image", path, base64: image.content };
	}
	const text = await host.readText(resolvedPath, MAX_TEXT_BYTES);
	if (text.content.slice(0, BINARY_SNIFF_BYTES).includes("\0"))
		return { kind: "binary", path };
	return text.exceededLimit
		? { kind: "too-large", path }
		: { kind: "text", path, contents: text.content };
}
