import { createHash } from "node:crypto";
import {
	accessSync,
	closeSync,
	constants,
	fstatSync,
	linkSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	openSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	renameSync,
	rmdirSync,
	symlinkSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, relative } from "node:path";

const store = ".paradev-cli";
const manifest = "paradev-release.json";
const versionPattern = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.]+)?$/;
const releasePattern = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.]+)?-\w{6}$/;
const launchers = ["superset", "superset-host"] as const;

function stat(path: string) {
	return lstatSync(path, { throwIfNoEntry: false });
}

function directory(path: string) {
	if (!stat(path)) mkdirSync(path);
	if (!lstatSync(path).isDirectory())
		throw new Error(`Expected a directory at ${path}`);
}

function inventory(root: string) {
	const hash = createHash("sha256");
	const files: string[] = [];
	const folders: string[] = [];
	function visit(dir: string) {
		for (const name of readdirSync(dir).sort()) {
			const path = join(dir, name);
			const key = relative(root, path);
			if (key === manifest) continue;
			const info = lstatSync(path);
			hash.update(JSON.stringify(key));
			if (info.isDirectory()) {
				hash.update("d");
				visit(path);
				folders.push(path);
			} else {
				if (info.isSymbolicLink())
					hash.update(`l${JSON.stringify(readlinkSync(path))}`);
				else if (info.isFile())
					hash.update(
						`f${createHash("sha256").update(readFileSync(path)).digest("hex")}`,
					);
				else throw new Error(`Unexpected file at ${path}`);
				files.push(path);
			}
		}
	}
	visit(root);
	return { digest: hash.digest("hex"), files, folders };
}

export function writeReleaseManifest(root: string, version: string) {
	writeFileSync(
		join(root, manifest),
		JSON.stringify({ version, digest: inventory(root).digest }),
	);
}

function verifyRelease(path: string) {
	if (!stat(path)?.isDirectory() || !stat(join(path, manifest))?.isFile())
		throw new Error(`Missing Paradev release at ${path}`);
	const { version, digest } = JSON.parse(
		readFileSync(join(path, manifest), "utf8"),
	);
	if (typeof version !== "string" || !versionPattern.test(version))
		throw new Error("Invalid Paradev release version");
	const contents = inventory(path);
	if (contents.digest !== digest)
		throw new Error(`Modified or incomplete Paradev release at ${path}`);
	for (const entry of [
		"bin/superset",
		"bin/superset-host",
		"lib/node",
		"lib/host-service.js",
	]) {
		const file = join(path, entry);
		if (!stat(file)?.isFile()) throw new Error(`Missing ${entry}`);
		accessSync(
			file,
			entry === "lib/host-service.js" ? constants.R_OK : constants.X_OK,
		);
	}
	return { version, ...contents };
}

export function installRootFromExecPath(execPath: string): string | null {
	const bundle = dirname(dirname(execPath));
	const releases = dirname(bundle);
	if (
		!releasePattern.test(basename(bundle)) ||
		basename(releases) !== "releases" ||
		basename(dirname(releases)) !== store
	)
		return null;
	return dirname(dirname(releases));
}

export function currentRelease(root: string): string {
	const dir = join(root, store);
	const target = readlinkSync(join(dir, "current"));
	if (
		!stat(dir)?.isDirectory() ||
		!stat(join(dir, "releases"))?.isDirectory() ||
		dirname(target) !== "releases" ||
		!releasePattern.test(basename(target)) ||
		!stat(join(dir, target))?.isDirectory()
	) {
		throw new Error(`Invalid Paradev release link at ${dir}`);
	}
	return join(dir, target);
}

function switchLink(link: string, target: string) {
	const temp = mkdtempSync(join(dirname(link), ".switch-"));
	const next = join(temp, "next");
	try {
		symlinkSync(target, next);
		renameSync(next, link);
	} finally {
		if (stat(next)) unlinkSync(next);
		rmdirSync(temp);
	}
}

export function rollbackRelease(root: string, previous: string) {
	const dir = join(root, store);
	if (
		dirname(previous) !== join(dir, "releases") ||
		!releasePattern.test(basename(previous))
	)
		throw new Error("Invalid rollback release");
	currentRelease(root);
	const { version } = verifyRelease(previous);
	switchLink(join(dir, "current"), relative(dir, previous));
	return version;
}

function lockFile(file: string, shared: boolean, create = false) {
	const fd = openSync(
		file,
		constants.O_NOFOLLOW |
			(create ? constants.O_CREAT : 0) |
			(shared ? constants.O_RDONLY : constants.O_RDWR),
		0o600,
	);
	try {
		// Bun cannot call the native module's uv_get_osfhandle. Install with bundled Node.
		if (process.versions.bun) throw new Error("Release locks require Node.js");
		const { tryLock }: typeof import("fs-native-extensions") = createRequire(
			import.meta.url,
		)("fs-native-extensions");
		if (!tryLock(fd, { shared })) throw new Error(`Lock busy: ${file}`);
		// A paused reader can acquire the lock after cleanup unlinked the file.
		const locked = fstatSync(fd);
		const current = stat(file);
		if (
			!locked.isFile() ||
			current?.ino !== locked.ino ||
			current.dev !== locked.dev
		)
			throw new Error(`Lock file changed: ${file}`);
		return () => closeSync(fd);
	} catch (error) {
		closeSync(fd);
		throw error;
	}
}

// The host can time out and release its update lock while the installer child is still running.
export function lockActivation(root: string) {
	if (!stat(root)?.isDirectory())
		throw new Error(`Invalid install directory: ${root}`);
	const dir = join(root, store);
	directory(dir);
	return lockFile(join(dir, "activation.lock"), false, true);
}

export function pinRelease(...paths: string[]) {
	const releases = new Set(
		paths.filter(installRootFromExecPath).map((file) => dirname(dirname(file))),
	);
	for (const release of releases) lockFile(join(release, manifest), true);
}

function pruneRelease(path: string) {
	let unlock: (() => void) | undefined;
	try {
		if (!stat(path)?.isDirectory()) return;
		unlock = lockFile(join(path, manifest), false);
		const { version, files, folders } = verifyRelease(path);
		if (!basename(path).startsWith(`${version}-`)) return;
		unlinkSync(join(path, manifest));
		for (const file of files) unlinkSync(file);
		for (const folder of folders) rmdirSync(folder);
		rmdirSync(path);
	} catch {
		// Leave busy, modified or incomplete releases for the next update.
	} finally {
		unlock?.();
	}
}

function prepareLaunchers(root: string, installed: boolean, legacy?: string) {
	const backup = join(root, store, "legacy");
	const entries = launchers.map((name) => join("bin", name));
	const daemon = "lib/pty-daemon.js";
	if (
		(!installed && legacy && stat(join(legacy, daemon))?.isFile()) ||
		stat(join(backup, basename(daemon)))
	) {
		if (!stat(join(root, "lib"))?.isDirectory())
			throw new Error("Invalid legacy library directory");
		entries.push(daemon);
	}
	const pending = [];
	const backups = [];
	for (const entry of entries) {
		const path = join(root, entry);
		const target = join("..", store, "current", entry);
		const info = stat(path);
		if (info?.isSymbolicLink() && readlinkSync(path) === target) continue;
		if (info) {
			const saved = join(backup, basename(entry));
			const original = stat(saved);
			if (!info.isFile() || (entry !== daemon && !(info.mode & 0o111)))
				throw new Error(`Refusing to replace ${path}`);
			if (
				original &&
				(!stat(backup)?.isDirectory() ||
					original.ino !== info.ino ||
					original.dev !== info.dev)
			)
				throw new Error(`Refusing to replace ${path}`);
			if (!installed) {
				if (
					!legacy ||
					!stat(join(legacy, entry))?.isFile() ||
					!readFileSync(path).equals(readFileSync(join(legacy, entry)))
				)
					throw new Error(
						`Refusing to replace ${path}. For a standalone migration specify --migrate-from <installed version>.`,
					);
				if (!original) backups.push({ path, saved });
			} else if (!original) {
				throw new Error(`Refusing to replace ${path}`);
			}
		}
		pending.push({ path, target });
	}
	if (backups.length) directory(backup);
	for (const { path, saved } of backups) linkSync(path, saved);
	return pending;
}

export function installBundle(
	root: string,
	staged: string,
	expectedVersion?: string,
	options: { legacy?: string; cliPid?: number } = {},
) {
	const { version } = verifyRelease(staged);
	if (expectedVersion && version !== expectedVersion)
		throw new Error(`Expected CLI ${expectedVersion}, received ${version}`);
	const dir = join(root, store);
	const bin = join(root, "bin");
	const releases = join(dir, "releases");
	const current = join(dir, "current");
	if (!stat(root)?.isDirectory())
		throw new Error(`Invalid install directory: ${root}`);
	directory(bin);
	directory(dir);
	directory(releases);
	const previous = stat(current) ? currentRelease(root) : null;
	const alias = join(bin, "paradev");
	if (
		stat(alias) &&
		(!stat(alias)?.isSymbolicLink() || readlinkSync(alias) !== "superset")
	)
		throw new Error(`Refusing to replace ${alias}`);
	const pending = prepareLaunchers(root, !!previous, options.legacy);
	if (previous) {
		for (const name of readdirSync(releases)) {
			if (releasePattern.test(name) && name !== basename(previous))
				pruneRelease(join(releases, name));
		}
	}
	if (options.cliPid !== undefined && process.ppid !== options.cliPid)
		throw new Error("Update cancelled before activation");
	const release = mkdtempSync(join(releases, `${version}-`));
	renameSync(staged, release);
	switchLink(current, relative(dir, release));
	for (const { path, target } of pending) switchLink(path, target);
	if (!stat(alias)) symlinkSync("superset", alias);
	return release;
}
