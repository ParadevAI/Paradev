import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolveCommand } from "@superset/shared/resolve-command";
import { DEFAULT_IGNORE_DIR_NAMES } from "@superset/workspace-fs/ignore-defaults";

const execFileAsync = promisify(execFile);

// Bounds for a pathological repo (thousands of ignored entries): the caller
// turns each dir into a per-event glob/prefix check, so an unbounded list
// would trade watcher churn for matcher churn. Dirs named like generated
// output are never capped: they are the subtrees that must not be watched,
// and a monorepo can have more of them than any fixed cap.
const MAX_OTHER_IGNORED_DIRS = 200;
const TIMEOUT_MS = 3_000;
const MAX_BUFFER_BYTES = 10 * 1024 * 1024;

/** Why git failed, without the command line: it holds the workspace's paths. */
export function failureReason(error: unknown, timeoutMs: number): string {
	const fields = (error ?? {}) as {
		code?: unknown;
		signal?: unknown;
		killed?: unknown;
		stderr?: unknown;
	};
	if (fields.killed === true) return `timed out after ${timeoutMs}ms`;
	if (typeof fields.signal === "string") return `killed by ${fields.signal}`;
	const stderr = String(fields.stderr ?? "")
		.trim()
		.split("\n")[0];
	if (typeof fields.code === "number") {
		return stderr ? `exit ${fields.code}: ${stderr}` : `exit ${fields.code}`;
	}
	return typeof fields.code === "string" ? fields.code : "unknown error";
}

/**
 * Worktree-relative directories that git ignores entirely, straight from
 * `git ls-files --others --ignored --exclude-standard --directory`. Asking
 * git (instead of parsing .gitignore) keeps the answer authoritative across
 * nested .gitignore files, `.git/info/exclude`, and the global excludesfile.
 *
 * Only collapsed `dir/` entries are returned: `--directory` collapses a
 * directory to one entry only when nothing inside it is tracked, so pruning
 * these subtrees can never hide a tracked file's changes. Individual ignored
 * files (e.g. `.env`) are deliberately excluded — files stay watched so an
 * open gitignored file still live-reloads.
 *
 * `under` limits the listing to those root-relative dirs, matched literally.
 *
 * Rejects for a non-git root, a timeout, and every other failure: an empty
 * answer would tell the watcher that nothing is ignored any more.
 */
export async function listGitIgnoredDirs(
	rootPath: string,
	under?: readonly string[],
): Promise<string[]> {
	const { stdout } = await execFileAsync(
		resolveCommand("git"),
		[
			"--literal-pathspecs",
			"-C",
			rootPath,
			"ls-files",
			"--others",
			"--ignored",
			"--exclude-standard",
			"--directory",
			"-z",
			...(under ? ["--", ...under] : []),
		],
		{ timeout: TIMEOUT_MS, maxBuffer: MAX_BUFFER_BYTES },
	).catch((error: unknown) => {
		throw new Error(`git ls-files failed: ${failureReason(error, TIMEOUT_MS)}`);
	});
	const dirs: string[] = [];
	let others = 0;
	for (const entry of stdout.split("\0")) {
		if (!entry.endsWith("/")) continue;
		const dir = entry.slice(0, -1);
		const name = dir.slice(dir.lastIndexOf("/") + 1);
		if (!DEFAULT_IGNORE_DIR_NAMES.has(name)) {
			if (others >= MAX_OTHER_IGNORED_DIRS) continue;
			others += 1;
		}
		dirs.push(dir);
	}
	return dirs;
}
