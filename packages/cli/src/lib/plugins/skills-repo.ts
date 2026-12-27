import fs from "node:fs";
import path from "node:path";

export const SKILLS_REPO_SOURCES = [
	"plugins/paradev",
	"scripts/skills-repo",
] as const;
const LICENSE = "LICENSE.md";

export interface SkillsRepoFile {
	path: string;
	source: string;
}

function trackedFiles(root: string, dir: string): string[] {
	const result = Bun.spawnSync({
		cmd: ["git", "ls-files", "-z", "--", dir],
		cwd: root,
		stdout: "pipe",
		stderr: "pipe",
	});
	if (!result.success)
		throw new Error(`git ls-files ${dir} failed: ${result.stderr}`);
	return result.stdout.toString().split("\0").filter(Boolean);
}

/** Every file of the public skills repo, keyed by its path there, sorted by path. */
export function skillsRepoFiles(root: string): SkillsRepoFile[] {
	const files = new Map<string, string>([[LICENSE, LICENSE]]);
	for (const dir of SKILLS_REPO_SOURCES) {
		for (const source of trackedFiles(root, dir)) {
			const target = path.posix.relative(dir, source);
			const existing = files.get(target);
			if (existing)
				throw new Error(`${source} and ${existing} both render to ${target}`);
			files.set(target, source);
		}
	}
	return [...files]
		.map(([target, source]) => ({ path: target, source }))
		.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** Replaces everything in `out` except `.git` with the rendered repo. */
export function renderSkillsRepo(root: string, out: string): SkillsRepoFile[] {
	const target = path.resolve(out);
	const relative = path.relative(target, path.resolve(root));
	if (relative === "" || !relative.startsWith(".."))
		throw new Error(`${out} contains the source repository`);
	fs.mkdirSync(target, { recursive: true });
	const entries = fs.readdirSync(target).filter((name) => name !== ".git");
	if (entries.length && !fs.existsSync(path.join(target, ".git")))
		throw new Error(`${out} is not empty and is not a git checkout`);

	const files = skillsRepoFiles(root);
	for (const name of entries)
		fs.rmSync(path.join(target, name), { recursive: true });
	for (const file of files) {
		const from = path.join(root, file.source);
		const to = path.join(target, file.path);
		fs.mkdirSync(path.dirname(to), { recursive: true });
		fs.copyFileSync(from, to);
		fs.chmodSync(to, fs.statSync(from).mode & 0o111 ? 0o755 : 0o644);
	}
	return files;
}
