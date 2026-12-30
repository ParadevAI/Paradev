import { chatWorkspacePath } from "@superset/chat/core";
import { bareWebUrl } from "@superset/shared/bare-web-url";
import {
	sandboxRelativePath,
	splitFileLocation,
} from "@superset/shared/file-links";

export function workspaceFileReference(source: string): string {
	return bareWebUrl(source) ? `./${source}` : source;
}

export function sandboxWorkspaceSource(source: string): string | null {
	if (!/^sandbox:/i.test(source))
		return source.replace(/^file:\/\//i, "file://");
	const relative = sandboxRelativePath(source);
	if (relative === null) return null;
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
