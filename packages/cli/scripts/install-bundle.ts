import {
	linkSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	realpathSync,
	renameSync,
	rmdirSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";

function matches(path: string, reference: string): boolean {
	const file = lstatSync(path);
	const expected = lstatSync(reference, { throwIfNoEntry: false });
	if (file.isSymbolicLink() && expected?.isSymbolicLink()) {
		return readlinkSync(path) === readlinkSync(reference);
	}
	return (
		file.isFile() &&
		!!expected?.isFile() &&
		file.size === expected.size &&
		readFileSync(path).equals(readFileSync(reference))
	);
}

function install(root: string, staged: string, previous?: string) {
	const directories: string[] = [];
	const files: { relative: string; reference?: string }[] = [];

	function inspect(relative: string) {
		const source = join(staged, relative);
		const target = join(root, relative);
		const existing = lstatSync(target, { throwIfNoEntry: false });
		if (lstatSync(source).isDirectory()) {
			if (existing && !existing.isDirectory()) {
				throw new Error(
					`Expected a directory at ${target}. Refusing to follow links or replace files.`,
				);
			}
			if (!existing) directories.push(target);
			for (const child of readdirSync(source)) inspect(join(relative, child));
			return;
		}
		const reference =
			existing && previous ? join(previous, relative) : undefined;
		if (existing) {
			if (matches(target, source)) return;
			if (!reference || !matches(target, reference)) {
				throw new Error(
					`Refusing to overwrite ${target}. Use --migrate-from <installed version> or choose an empty SUPERSET_HOME.`,
				);
			}
		}
		files.push({ relative, reference });
	}

	inspect(".");
	for (const directory of directories) mkdirSync(directory);
	for (const { relative, reference } of files) {
		const source = join(staged, relative);
		const target = join(root, relative);
		if (realpathSync(dirname(target)) !== dirname(target))
			throw new Error(`Directory changed during installation: ${target}`);
		if (!reference) {
			linkSync(source, target);
			continue;
		}
		if (!matches(target, reference))
			throw new Error(`File changed during installation: ${target}`);
		renameSync(source, target);
	}
}

const [root, staged, previous] = process.argv.slice(2);
if (!root || !staged) throw new Error("Missing installation directory");
if (lstatSync(resolve(root)).isSymbolicLink())
	throw new Error("Use the physical install directory instead of a symlink");
const prefix = realpathSync(root);
// The legacy updater uses the sibling path and cannot swap a root with a read-only parent.
let lock = `${prefix}.update-lock`;
try {
	mkdirSync(lock);
} catch (error) {
	if (
		(error as NodeJS.ErrnoException).code !== "EACCES" ||
		lstatSync(lock, { throwIfNoEntry: false })
	)
		throw error;
	lock = join(prefix, ".paradev-install-lock");
	mkdirSync(lock);
}
try {
	install(prefix, resolve(staged), previous);
} finally {
	rmdirSync(lock);
}
