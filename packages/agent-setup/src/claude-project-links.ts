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

function projectRenames(legacyHomeDir: string, homeDir: string) {
	return ["worktrees", "sessions"].map((dir) => ({
		from: claudeProjectDirName(path.join(legacyHomeDir, dir)),
		to: claudeProjectDirName(path.join(homeDir, dir)),
	}));
}

function projectPair(name: string, renames: ReturnType<typeof projectRenames>) {
	if (name.length > PROJECT_DIR_MAX_LENGTH || !/^[a-zA-Z0-9-]+$/.test(name))
		return null;
	for (const { from, to } of renames) {
		if (name.startsWith(`${from}-`)) {
			const current = to + name.slice(from.length);
			if (current.length <= PROJECT_DIR_MAX_LENGTH)
				return { legacy: name, current };
		} else if (name.startsWith(`${to}-`)) {
			const legacy = from + name.slice(to.length);
			if (legacy.length <= PROJECT_DIR_MAX_LENGTH)
				return { legacy, current: name };
		}
	}
	return null;
}

export function movedClaudeProjectPath(
	project: string,
	move: { from: string; to: string },
): string | null {
	const name = path.basename(project);
	const pair = projectPair(name, projectRenames(move.from, move.to));
	if (!pair) return null;
	const target = name === pair.legacy ? pair.current : pair.legacy;
	return fs.readlinkSync(project) === target
		? path.join(path.dirname(project), target)
		: null;
}

type ProjectOperation = "move" | "link" | "repair";

const PENDING_MOVE = ".paradev-move-";

/**
 * Claude cannot create a project at a dangling link. Keep the real directory
 * at the current name and an alias for sessions still using the old path.
 */
export function moveClaudeProjectsAfterHomeMove(args: {
	legacyHomeDir: string;
	homeDir: string;
	claudeConfigDirs?: string[];
	operation: ProjectOperation;
}): number {
	const renames = projectRenames(args.legacyHomeDir, args.homeDir);
	let changed = 0;
	const visited = new Set<string>();
	for (const configDir of args.claudeConfigDirs ??
		claudeConfigDirCandidates()) {
		let projects: string;
		let entries: fs.Dirent[];
		try {
			projects = fs.realpathSync(path.join(configDir, "projects"));
			if (visited.has(projects)) continue;
			visited.add(projects);
			entries = fs.readdirSync(projects, { withFileTypes: true });
		} catch {
			continue;
		}
		const pairs = new Map<string, string>();
		for (const entry of entries) {
			const pendingName =
				entry.isDirectory() && entry.name.startsWith(PENDING_MOVE)
					? entry.name.slice(PENDING_MOVE.length).match(/^\d+-\d+-(.+)$/)?.[1]
					: undefined;
			const isSource =
				pendingName !== undefined ||
				(args.operation !== "repair" &&
					(entry.isDirectory() || entry.isSymbolicLink()));
			if (!isSource && !entry.isSymbolicLink()) continue;
			const name = pendingName ?? entry.name;
			const pair = projectPair(name, renames);
			if (!pair) continue;
			if (name === pair.legacy && !isSource) continue;
			if (name === pair.current && !entry.isSymbolicLink()) continue;
			pairs.set(pair.legacy, pair.current);
		}
		for (const [oldName, newName] of pairs) {
			try {
				if (moveProject(projects, oldName, newName, args.operation)) changed++;
			} catch {}
		}
	}
	return changed;
}

function moveProject(
	projects: string,
	oldName: string,
	newName: string,
	operation: ProjectOperation,
): boolean {
	const oldPath = path.join(projects, oldName);
	const newPath = path.join(projects, newName);
	const old = fs.lstatSync(oldPath, { bigint: true, throwIfNoEntry: false });
	const current = fs.lstatSync(newPath, {
		bigint: true,
		throwIfNoEntry: false,
	});
	const linked =
		current?.isSymbolicLink() && fs.readlinkSync(newPath) === oldName;
	if (!old && linked) {
		fs.unlinkSync(newPath);
		return true;
	}

	if (
		operation !== "repair" &&
		!current &&
		old?.isSymbolicLink() &&
		fs.statSync(oldPath, { throwIfNoEntry: false })?.isDirectory()
	) {
		fs.symlinkSync(fs.readlinkSync(oldPath), newPath, "dir");
		return true;
	}

	if (operation === "link") {
		if (current || !old?.isDirectory()) return false;
		fs.symlinkSync(oldName, newPath, "dir");
		return true;
	}

	// After a crash, only finish the rename for the directory we marked.
	const source = current?.isDirectory() ? current : old;
	if (!source?.isDirectory()) return false;
	const marker = path.join(
		projects,
		`${PENDING_MOVE}${source.dev}-${source.ino}-${oldName}`,
	);
	const pending = fs
		.lstatSync(marker, { throwIfNoEntry: false })
		?.isDirectory();
	if (current?.isDirectory()) {
		if (!pending) return false;
		if (
			old?.isDirectory() ||
			(old?.isSymbolicLink() && fs.readlinkSync(oldPath) === newName)
		) {
			fs.rmdirSync(marker);
			return false;
		}
		if (old) return false;
	} else {
		if (current && !linked) return false;
		if (!pending) {
			if (operation === "repair" && !linked) return false;
			fs.mkdirSync(marker);
		}
		if (linked) {
			if (fs.readlinkSync(newPath) !== oldName) return false;
			fs.unlinkSync(newPath);
		}
		try {
			if (fs.lstatSync(newPath, { throwIfNoEntry: false })) return false;
			fs.renameSync(oldPath, newPath);
		} catch {
			// A mounted project can be read even when its directory cannot move.
			const remaining = fs.lstatSync(oldPath, {
				bigint: true,
				throwIfNoEntry: false,
			});
			if (remaining?.dev !== source.dev || remaining.ino !== source.ino)
				return false;
			fs.symlinkSync(oldName, newPath, "dir");
			fs.rmdirSync(marker);
			return !linked;
		}
	}
	fs.symlinkSync(newName, oldPath, "dir");
	fs.rmdirSync(marker);
	return true;
}

export function claudeConfigDirCandidates(): string[] {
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
