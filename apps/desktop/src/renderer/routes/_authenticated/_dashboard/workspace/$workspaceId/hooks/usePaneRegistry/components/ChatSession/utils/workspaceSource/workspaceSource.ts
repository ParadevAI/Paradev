import { chatWorkspacePath } from "@superset/chat/core";
import { bareWebUrl } from "@superset/shared/bare-web-url";
import { splitFileLocation } from "renderer/lib/fileLocation";

export function workspaceFileReference(source: string): string {
	return bareWebUrl(source) ? `./${source}` : source;
}

const SANDBOX_ROOT = /^sandbox:(?:\/\/)?\/workspace\//i;

export function sandboxWorkspaceSource(source: string): string | null {
	if (!/^sandbox:/i.test(source))
		return source.replace(/^file:\/\//i, "file://");
	if (!SANDBOX_ROOT.test(source)) return null;
	const relative = source.replace(SANDBOX_ROOT, "");
	const location = splitFileLocation(relative);
	if (/[?#]/.test(location.path) || !chatWorkspacePath(location.path))
		return null;
	if (
		relative.includes(":") &&
		location.row !== undefined &&
		!relative.startsWith("./")
	) {
		return `./${relative}`;
	}
	return workspaceFileReference(relative);
}

export function workspaceMediaSource(source: string, root?: string): string {
	const path = source.replace(/^file:\/\/(?:localhost)?(?=\/)/i, "");
	if (!root || !path.startsWith("/")) return path;
	const prefix = root.endsWith("/") ? root : `${root}/`;
	if (path.startsWith(prefix)) return path.slice(prefix.length);
	const encoded = prefix.split("/").map(encodeURIComponent).join("/");
	return path.startsWith(encoded) ? path.slice(encoded.length) : path;
}
