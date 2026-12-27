import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
	accessSync,
	closeSync,
	constants,
	lstatSync,
	mkdtempSync,
	openSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	readSync,
	renameSync,
	rmdirSync,
	type Stats,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";

const MARKER = ".paradev-runtime";

type Entry = { path: string; stat: Stats };

function digest(root: string, entries?: Entry[]): string {
	const hash = createHash("sha256");
	const buffer = Buffer.allocUnsafe(256 * 1024);
	function visit(directory: string) {
		for (const name of readdirSync(directory).sort()) {
			if (directory === root && name === MARKER) continue;
			const path = join(directory, name);
			const stat = lstatSync(path);
			hash.update(JSON.stringify(name));
			if (stat.isDirectory()) {
				hash.update("[");
				visit(path);
				hash.update("]");
			} else if (stat.isSymbolicLink()) {
				hash.update(JSON.stringify(readlinkSync(path)));
			} else if (stat.isFile()) {
				hash.update(`file:${stat.size}:${stat.mode & 0o111}:`);
				const fd = openSync(path, "r");
				try {
					for (;;) {
						const size = readSync(fd, buffer, 0, buffer.length, null);
						if (!size) break;
						hash.update(buffer.subarray(0, size));
					}
				} finally {
					closeSync(fd);
				}
			} else {
				throw new Error(`Unexpected runtime entry: ${path}`);
			}
			entries?.push({ path, stat });
		}
	}
	visit(root);
	return hash.digest("hex");
}

function hasMarker(root: string) {
	return (
		lstatSync(root, { throwIfNoEntry: false })?.isDirectory() === true &&
		lstatSync(join(root, MARKER), { throwIfNoEntry: false })?.isFile() === true
	);
}

export async function verifyBundle(staged: string, version: string) {
	for (const name of ["bin/superset", "bin/superset-host", "lib/node"]) {
		const path = join(staged, name);
		if (!lstatSync(path).isFile())
			throw new Error(`Invalid executable: ${path}`);
		accessSync(path, constants.X_OK);
	}
	if (
		readlinkSync(join(staged, "bin", "paradev")) !== "superset" ||
		!lstatSync(join(staged, "lib", "host-service.js")).isFile()
	)
		throw new Error("Invalid Paradev bundle");
	const { stdout } = await promisify(execFile)(
		join(staged, "bin", "superset"),
		["--version"],
		// CLI startup can migrate the user's app home even for --version.
		{ env: { PATH: process.env.PATH, HOME: staged } },
	);
	if (stdout.trim() !== version)
		throw new Error(`Unexpected release version. Expected ${version}`);
}

export function isStandaloneRuntime(root: string): boolean {
	return basename(root) === "runtime" && hasMarker(root);
}

function verify(root: string, entries?: Entry[]) {
	if (
		!hasMarker(root) ||
		readFileSync(join(root, MARKER), "utf8") !== digest(root, entries)
	)
		throw new Error(
			`Refusing to replace an unmanaged or modified runtime at ${root}. Keep personal files outside the runtime directory.`,
		);
}

function swap(root: string, staged: string) {
	const backup = mkdtempSync(`${root}.backup-`);
	renameSync(root, backup);
	try {
		renameSync(staged, root);
	} catch (error) {
		renameSync(backup, root);
		throw error;
	}
	return backup;
}

function checkBackup(root: string, backup: string, entries?: Entry[]) {
	if (
		basename(root) !== "runtime" ||
		!backup.startsWith(root) ||
		!/^\.backup-[a-zA-Z0-9]{6}$/.test(backup.slice(root.length))
	)
		throw new Error(`Invalid runtime backup: ${backup}`);
	verify(backup, entries);
}

export function discardBackup(root: string, backup: string) {
	const entries: Entry[] = [];
	checkBackup(root, backup, entries);
	// A terminal can still write through its old working directory after the rename.
	for (const { path, stat } of entries) {
		const current = lstatSync(path);
		if (
			current.dev !== stat.dev ||
			current.ino !== stat.ino ||
			(!stat.isDirectory() && current.ctimeMs !== stat.ctimeMs)
		)
			throw new Error(`Runtime changed during cleanup: ${path}`);
		if (stat.isDirectory()) rmdirSync(path);
		else unlinkSync(path);
	}
	unlinkSync(join(backup, MARKER));
	rmdirSync(backup);
}

export function restoreBackup(root: string, backup: string) {
	checkBackup(root, backup);
	if (!isStandaloneRuntime(root))
		throw new Error(`Unexpected runtime at ${root}`);
	return swap(root, backup);
}

// Only recover the exact directory that the host observed before the swap.
export function captureRuntimeForRecovery(root: string) {
	const before = lstatSync(root, { bigint: true });
	function isOriginal(path: string) {
		const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false });
		return (
			stat?.dev === before.dev &&
			stat.ino === before.ino &&
			stat.birthtimeNs === before.birthtimeNs
		);
	}
	return () => {
		if (isOriginal(root)) return;
		const parent = dirname(root);
		const name = readdirSync(parent).find(
			(entry) =>
				entry.startsWith("runtime.backup-") && isOriginal(join(parent, entry)),
		);
		if (!name)
			throw new Error(`Cannot locate the previous runtime for ${root}`);
		const backup = join(parent, name);
		if (!lstatSync(root, { throwIfNoEntry: false })) {
			checkBackup(root, backup);
			renameSync(backup, root);
			return;
		}
		return restoreBackup(root, backup);
	};
}

export function installRuntime(
	root: string,
	staged: string,
	keepBackup = false,
) {
	if (basename(root) !== "runtime" || !lstatSync(staged).isDirectory())
		throw new Error("Expected a standalone runtime");
	writeFileSync(join(staged, MARKER), digest(staged), { flag: "wx" });
	const existing = lstatSync(root, { throwIfNoEntry: false });
	if (existing) verify(root);
	if (!existing) {
		renameSync(staged, root);
		return;
	}
	const backup = swap(root, staged);
	if (keepBackup) return backup;
	try {
		discardBackup(root, backup);
	} catch (error) {
		console.warn(
			`Installed successfully. Could not finish cleaning up ${backup}: ${String(error)}`,
		);
		return backup;
	}
}
