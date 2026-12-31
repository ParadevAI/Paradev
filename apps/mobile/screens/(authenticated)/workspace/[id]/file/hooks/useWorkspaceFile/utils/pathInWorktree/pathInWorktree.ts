/** A host's absolute path as the user names it: relative inside the worktree, else unchanged. */
export function pathInWorktree(
	path: string,
	worktreePath: string | null,
): string {
	const root = worktreePath?.replace(/[\\/]$/, "");
	if (!root || !path.startsWith(root)) return path;
	const rest = path.slice(root.length);
	return /^[\\/]/.test(rest) ? rest.slice(1) : path;
}
