import fs from "node:fs";
import path from "node:path";
import { resolveUserHomeDir } from "./paths";

/**
 * Claude Code names a session's project directory after its working directory
 * (resolved through symlinks, NFC-normalized) with every non-alphanumeric
 * UTF-16 code unit replaced by `-`, and past 200 characters truncates it and
 * appends a hash of the full path.
 */
const PROJECT_DIR_MAX_LENGTH = 200;

function projectPathHash(value: string): string {
	let hash = 0;
	for (let i = 0; i < value.length; i++) {
		hash = ((hash << 5) - hash + value.charCodeAt(i)) | 0;
	}
	return Math.abs(hash).toString(36);
}

export function claudeProjectDirName(worktreePath: string): string {
	const normalized = worktreePath.normalize("NFC").replace(/(?<=.)[\\/]+$/, "");
	const encoded = normalized.replaceAll(/[^a-zA-Z0-9]/g, "-");
	if (encoded.length <= PROJECT_DIR_MAX_LENGTH) return encoded;
	return `${encoded.slice(0, PROJECT_DIR_MAX_LENGTH)}-${projectPathHash(normalized)}`;
}

/**
 * After the app home moves, a worktree's real path changes, and Claude Code
 * files its sessions under a new project directory. Moves each old directory
 * to its new name so `/resume` and `--continue` in an existing workspace
 * still list sessions from before the move, and replaces the links that
 * earlier builds left under the new names. A second run changes nothing.
 * Covers every Claude config dir: `~/.claude`, `CLAUDE_CONFIG_DIR` entries
 * and the per-account dirs kept in hidden folders under home or `~/.config`;
 * only dirs whose `projects/` holds old worktree entries are touched. Names
 * Claude already hashed cannot be mapped and are skipped.
 */
export function moveClaudeProjectsAfterHomeMove(args: {
	legacyHomeDir: string;
	homeDir: string;
	claudeConfigDirs?: string[];
}): number {
	const renames = ["worktrees", "sessions"].map((dir) => ({
		from: claudeProjectDirName(path.join(args.legacyHomeDir, dir)),
		to: claudeProjectDirName(path.join(args.homeDir, dir)),
	}));
	let changed = 0;
	for (const configDir of args.claudeConfigDirs ??
		claudeConfigDirCandidates()) {
		changed += moveProjects(path.join(configDir, "projects"), renames);
	}
	return changed;
}

function moveProjects(
	projectsDir: string,
	renames: Array<{ from: string; to: string }>,
): number {
	let entries: fs.Dirent[];
	try {
		entries = fs.readdirSync(projectsDir, { withFileTypes: true });
	} catch {
		return 0;
	}
	let changed = 0;
	for (const entry of entries) {
		if (entry.name.length > PROJECT_DIR_MAX_LENGTH) continue;
		for (const { from, to } of renames) {
			if (entry.isDirectory() && entry.name.startsWith(`${from}-`)) {
				const newName = to + entry.name.slice(from.length);
				if (newName.length > PROJECT_DIR_MAX_LENGTH) continue;
				if (moveProject(projectsDir, entry.name, newName)) changed++;
			} else if (entry.isSymbolicLink() && entry.name.startsWith(`${to}-`)) {
				const oldName = from + entry.name.slice(to.length);
				if (removeBrokenLink(projectsDir, oldName, entry.name)) changed++;
			}
		}
	}
	return changed;
}

function moveProject(
	projectsDir: string,
	oldName: string,
	newName: string,
): boolean {
	const oldPath = path.join(projectsDir, oldName);
	const newPath = path.join(projectsDir, newName);
	const link = readLink(newPath);
	const linkedByEarlierBuild = link === oldName;
	if (linkedByEarlierBuild) {
		if (!unlink(newPath)) return false;
	} else if (link !== null || fs.existsSync(newPath)) {
		return false;
	}
	if (rename(oldPath, newPath)) {
		// Sessions that started before the move still write under the old name,
		// so the move only stands with that link.
		if (symlink(newName, oldPath)) return true;
		rename(newPath, oldPath);
	}
	if (linkedByEarlierBuild) symlink(oldName, newPath);
	return false;
}

/** Claude Code cannot make its project dir where a broken link is, so it saves no sessions. */
function removeBrokenLink(
	projectsDir: string,
	oldName: string,
	newName: string,
): boolean {
	const newPath = path.join(projectsDir, newName);
	if (readLink(newPath) !== oldName || fs.existsSync(newPath)) return false;
	return unlink(newPath);
}

function readLink(file: string): string | null {
	try {
		return fs.readlinkSync(file);
	} catch {
		return null;
	}
}

function unlink(file: string): boolean {
	try {
		fs.unlinkSync(file);
		return true;
	} catch {
		return false;
	}
}

function rename(from: string, to: string): boolean {
	try {
		fs.renameSync(from, to);
		return true;
	} catch {
		return false;
	}
}

function symlink(target: string, file: string): boolean {
	try {
		fs.symlinkSync(target, file, "dir");
		return true;
	} catch {
		return false;
	}
}

function claudeConfigDirCandidates(): string[] {
	const home = resolveUserHomeDir();
	const hiddenDirs = (dir: string) => {
		try {
			return fs
				.readdirSync(dir, { withFileTypes: true })
				.filter((entry) => entry.isDirectory() && entry.name.startsWith("."))
				.map((entry) => path.join(dir, entry.name));
		} catch {
			return [];
		}
	};
	const configDirs = (() => {
		try {
			return fs
				.readdirSync(path.join(home, ".config"), { withFileTypes: true })
				.filter((entry) => entry.isDirectory())
				.map((entry) => path.join(home, ".config", entry.name));
		} catch {
			return [];
		}
	})();
	const fromEnv = (process.env.CLAUDE_CONFIG_DIR ?? "")
		.split(",")
		.map((dir) => dir.trim())
		.filter(Boolean);
	return [...new Set([...fromEnv, ...hiddenDirs(home), ...configDirs])];
}
