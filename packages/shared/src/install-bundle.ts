import { createHash } from "node:crypto";
import {
	accessSync,
	constants,
	linkSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	renameSync,
	rmdirSync,
	symlinkSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative } from "node:path";

const store = ".paradev-cli";
const pinPattern = /^\.in-use-([1-9]\d*)-\w{6}$/;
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
			if (key === manifest || pinPattern.test(key)) continue;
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

// Other hosts and detached terminal daemons may still need their original files.
export function pinRelease(...paths: string[]) {
	const releases = new Set(
		paths.filter(installRootFromExecPath).map((file) => dirname(dirname(file))),
	);
	for (const release of releases) {
		const pin = mkdtempSync(join(release, `.in-use-${process.pid}-`));
		process.once("exit", () => {
			try {
				rmdirSync(pin);
			} catch {}
		});
	}
}

function inUse(path: string) {
	for (const entry of readdirSync(path)) {
		const pid = pinPattern.exec(entry)?.[1];
		if (!pid) continue;
		try {
			process.kill(Number(pid), 0);
			return true;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ESRCH") return true;
			rmdirSync(join(path, entry));
		}
	}
	return false;
}

function pruneRelease(path: string) {
	try {
		if (!stat(path)?.isDirectory() || inUse(path)) return;
		const { version, files, folders } = verifyRelease(path);
		if (!basename(path).startsWith(`${version}-`) || inUse(path)) return;
		for (const file of files) unlinkSync(file);
		for (const folder of folders) rmdirSync(folder);
		unlinkSync(join(path, manifest));
		rmdirSync(path);
	} catch {
		// Leave modified or incomplete releases for manual recovery.
	}
}

function launcherTarget(name: string) {
	return join("..", store, "current", "bin", name);
}

function prepareLaunchers(root: string, installed: boolean) {
	const bin = join(root, "bin");
	const backup = join(root, store, "legacy");
	const legacy =
		!installed &&
		[
			"bin/superset",
			"bin/superset-host",
			"lib/node",
			"lib/host-service.js",
		].every((path) => stat(join(root, path))?.isFile());
	return launchers.filter((name) => {
		const path = join(bin, name);
		const info = stat(path);
		if (!info) return true;
		if (info.isSymbolicLink() && readlinkSync(path) === launcherTarget(name))
			return false;
		if (!info.isFile() || !(info.mode & 0o111))
			throw new Error(`Refusing to replace ${path}`);
		if (legacy) directory(backup);
		const saved = join(backup, name);
		if (legacy && !stat(saved)) linkSync(path, saved);
		const original = stat(saved);
		if (!original || original.ino !== info.ino || original.dev !== info.dev)
			throw new Error(`Refusing to replace ${path}`);
		return true;
	});
}

export function installBundle(
	root: string,
	staged: string,
	expectedVersion?: string,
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
	const pending = prepareLaunchers(root, !!previous);
	if (previous) {
		for (const name of readdirSync(releases)) {
			if (releasePattern.test(name) && name !== basename(previous))
				pruneRelease(join(releases, name));
		}
	}
	const release = mkdtempSync(join(releases, `${version}-`));
	renameSync(staged, release);
	switchLink(current, relative(dir, release));
	for (const name of pending) switchLink(join(bin, name), launcherTarget(name));
	if (!stat(alias)) symlinkSync("superset", alias);
	return release;
}
