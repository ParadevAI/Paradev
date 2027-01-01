const FILE_URL_ROOT = /^file:\/\/(?:localhost)?(?=\/)/i;
const SANDBOX_ROOT = /^sandbox:(?:\/\/)?\/workspace\//i;

/** The path below `sandbox:/workspace/`, or null for any other source. */
export function sandboxRelativePath(source: string): string | null {
	return SANDBOX_ROOT.test(source) ? source.replace(SANDBOX_ROOT, "") : null;
}

/** An image or video source relative to the worktree when it is inside it. */
export function workspaceMediaSource(source: string, root?: string): string {
	const path = source.replace(FILE_URL_ROOT, "");
	if (!root || !path.startsWith("/")) return path;
	const prefix = root.endsWith("/") ? root : `${root}/`;
	if (path.startsWith(prefix)) return path.slice(prefix.length);
	const encoded = prefix.split("/").map(encodeURIComponent).join("/");
	return path.startsWith(encoded) ? path.slice(encoded.length) : path;
}
