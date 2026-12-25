import { chatWorkspacePath } from "@superset/chat/core";

const SANDBOX_ROOT = /^sandbox:(?:\/\/)?\/workspace\//i;

export function sandboxWorkspaceSource(source: string): string | null {
	if (!/^sandbox:/i.test(source)) return source;
	if (!SANDBOX_ROOT.test(source)) return null;
	const relative = source.replace(SANDBOX_ROOT, "");
	return chatWorkspacePath(relative) ? relative : null;
}

export function workspaceMediaSource(source: string, root?: string): string {
	const path = source.replace(/^file:\/\/(?:localhost)?(?=\/)/i, "");
	if (!root || !path.startsWith("/")) return path;
	const prefix = root.endsWith("/") ? root : `${root}/`;
	if (path.startsWith(prefix)) return path.slice(prefix.length);
	const encoded = prefix.split("/").map(encodeURIComponent).join("/");
	return path.startsWith(encoded) ? path.slice(encoded.length) : path;
}
