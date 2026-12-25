import { createHash } from "node:crypto";
import {
	linkSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	renameSync,
	rmSync,
	symlinkSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join, normalize } from "node:path";

const inventory = "paradev-install.json";

function fingerprint(file: string): string {
	const stat = lstatSync(file);
	if (stat.isSymbolicLink()) return `link:${readlinkSync(file)}`;
	if (!stat.isFile()) throw new Error(`Expected a file at ${file}`);
	return createHash("sha256").update(readFileSync(file)).digest("hex");
}

export function writeBundleInventory(root: string): void {
	const files: Record<string, string> = {};
	function visit(dir: string) {
		for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) visit(path);
			else files[path] = fingerprint(join(root, path));
		}
	}
	for (const dir of ["bin", "lib", "share"]) visit(dir);
	writeFileSync(join(root, inventory), JSON.stringify(files));
}

function verifyBundle(root: string, source = root): string[] {
	const file = join(source, inventory);
	if (!lstatSync(root).isDirectory() || !lstatSync(file).isFile()) {
		throw new Error(`Invalid Paradev install at ${root}`);
	}
	const files = JSON.parse(readFileSync(file, "utf8")) as Record<
		string,
		string
	>;
	if (
		!files["bin/superset"] ||
		!files["bin/superset-host"] ||
		!files["lib/node"]
	) {
		throw new Error(`Incomplete Paradev install at ${root}`);
	}
	const dirs = new Set<string>();
	for (const [path, expected] of Object.entries(files)) {
		if (!/^(bin|lib|share)\//.test(path) || normalize(path) !== path) {
			throw new Error(`Invalid bundle path: ${path}`);
		}
		const full = join(root, path);
		checkParents(root, path, dirs);
		if (fingerprint(full) !== expected) {
			throw new Error(`Refusing to replace modified file: ${full}`);
		}
	}
	return root === source
		? [...Object.keys(files), inventory]
		: Object.keys(files);
}

function checkParents(root: string, path: string, checked: Set<string>) {
	const parent = dirname(path);
	if (parent === "." || checked.has(parent)) return;
	checkParents(root, parent, checked);
	const dir = join(root, parent);
	const stat = lstatSync(dir, { throwIfNoEntry: false });
	if (stat && !stat.isDirectory())
		throw new Error(`Expected a directory at ${dir}`);
	checked.add(parent);
}

function linkFile(src: string, dest: string) {
	// macOS link() follows symlinks, which would turn bin/paradev into a second binary.
	if (lstatSync(src).isSymbolicLink()) symlinkSync(readlinkSync(src), dest);
	else linkSync(src, dest);
}

export function replaceBundle(root: string, staged: string): string {
	return installFiles(root, staged, verifyBundle(root));
}

export function installBundle(
	root: string,
	staged: string,
	legacy?: string,
): void {
	if (!lstatSync(root).isDirectory())
		throw new Error(`Invalid install directory: ${root}`);
	if (lstatSync(join(root, inventory), { throwIfNoEntry: false })) {
		rmSync(replaceBundle(root, staged), { recursive: true });
		return;
	}
	if (legacy) writeBundleInventory(legacy);
	const files = legacy ? verifyBundle(root, legacy) : [];
	rmSync(installFiles(root, staged, files), { recursive: true });
}

function installFiles(root: string, staged: string, files: string[]): string {
	const current = new Set(files);
	const next = verifyBundle(staged);
	const dirs = new Set<string>();
	for (const path of next) {
		if (current.has(path)) continue;
		checkParents(root, path, dirs);
		const dest = join(root, path);
		if (lstatSync(dest, { throwIfNoEntry: false })) {
			throw new Error(`Refusing to overwrite an unowned file: ${dest}`);
		}
	}

	const backup = mkdtempSync(`${root}.bak-`);
	const replaced: string[] = [];
	const incoming = new Set(next);
	try {
		for (const path of current) {
			const dest = join(backup, path);
			mkdirSync(dirname(dest), { recursive: true });
			linkFile(join(root, path), dest);
		}
		for (const path of next) {
			const dest = join(root, path);
			if (current.has(path)) {
				renameSync(join(staged, path), dest);
			} else {
				mkdirSync(dirname(dest), { recursive: true });
				linkFile(join(staged, path), dest);
			}
			replaced.push(path);
		}
		for (const path of current) {
			if (incoming.has(path)) continue;
			unlinkSync(join(root, path));
			replaced.push(path);
		}
		return backup;
	} catch (error) {
		for (const path of replaced.reverse()) {
			const dest = join(root, path);
			if (current.has(path)) renameSync(join(backup, path), dest);
			else unlinkSync(dest);
		}
		rmSync(backup, { recursive: true, force: true });
		throw error;
	}
}
