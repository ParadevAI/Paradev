import {
	getFileExtension,
	RASTER_IMAGE_EXTENSIONS,
} from "@superset/shared/media-files";

export function chatWorkspacePath(source: string): string | null {
	let path: string;
	try {
		path = decodeURIComponent(source.split(/[?#]/, 1)[0] ?? "");
	} catch {
		return null;
	}
	if (path.startsWith("./")) path = path.slice(2);
	if (
		path.startsWith("~") ||
		/[:\\%\p{Cc}]/u.test(path) ||
		path
			.split("/")
			.some(
				(segment) =>
					!segment ||
					segment === "." ||
					segment === ".." ||
					segment.trim() !== segment,
			)
	)
		return null;
	return path;
}

/** Chat images are relative to the worktree, never the renderer document. */
export function chatImagePath(source: string): string | null {
	const path = chatWorkspacePath(source);
	return path && RASTER_IMAGE_EXTENSIONS.has(getFileExtension(path))
		? path
		: null;
}
