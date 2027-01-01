import { MAX_THUMBNAIL_BYTES } from "@superset/shared/attachment-limits";
import { locatePath } from "@superset/shared/file-links";
import {
	BINARY_SNIFF_BYTES,
	getFileExtension,
	RASTER_IMAGE_EXTENSIONS,
} from "@superset/shared/media-files";
import type { FileHost } from "../../../../../utils/workspaceFileHost";

/** The code view draws every line at once. */
const MAX_TEXT_BYTES = 256 * 1024;

export type WorkspaceFile =
	| { kind: "missing" }
	| { kind: "folder" | "binary" | "too-large"; path: string }
	| { kind: "text"; path: string; contents: string }
	| { kind: "image"; path: string; base64: string };

/** Reads the file an agent named. Paths in the answer are absolute. */
export async function readWorkspaceFile(
	reference: string,
	host: FileHost,
): Promise<WorkspaceFile> {
	const located = await locatePath(reference, host);
	if (!located) return { kind: "missing" };
	const path = located.resolvedPath;
	if (located.isDirectory) return { kind: "folder", path };

	if (RASTER_IMAGE_EXTENSIONS.has(getFileExtension(path))) {
		const image = await host.readBase64(path, MAX_THUMBNAIL_BYTES);
		return image.exceededLimit
			? { kind: "too-large", path }
			: { kind: "image", path, base64: image.content };
	}
	const text = await host.readText(path, MAX_TEXT_BYTES);
	if (text.content.slice(0, BINARY_SNIFF_BYTES).includes("\0"))
		return { kind: "binary", path };
	return text.exceededLimit
		? { kind: "too-large", path }
		: { kind: "text", path, contents: text.content };
}
