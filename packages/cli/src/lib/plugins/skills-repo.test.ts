import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { renderSkillsRepo, skillsRepoFiles } from "./skills-repo";

const temps: string[] = [];

function tempDir(): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skills-repo-"));
	temps.push(dir);
	return dir;
}

function sourceRepo(files: Record<string, string>): string {
	const root = tempDir();
	for (const [file, content] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
		fs.writeFileSync(path.join(root, file), content);
	}
	Bun.spawnSync({ cmd: ["git", "init", "-q"], cwd: root });
	Bun.spawnSync({ cmd: ["git", "add", "-A"], cwd: root });
	return root;
}

afterEach(() => {
	for (const dir of temps.splice(0))
		fs.rmSync(dir, { recursive: true, force: true });
});

describe("skillsRepoFiles", () => {
	test("maps the plugin and the overlay to the repo root, with the license", () => {
		const root = sourceRepo({
			"LICENSE.md": "MIT",
			"plugins/paradev/README.md": "readme",
			"plugins/paradev/skills/page/SKILL.md": "page",
			"scripts/skills-repo/skills/extra/SKILL.md": "extra",
			"plugins/other/README.md": "other",
		});
		fs.writeFileSync(path.join(root, "plugins/paradev/untracked.md"), "x");
		expect(skillsRepoFiles(root)).toEqual([
			{ path: "LICENSE.md", source: "LICENSE.md" },
			{ path: "README.md", source: "plugins/paradev/README.md" },
			{
				path: "skills/extra/SKILL.md",
				source: "scripts/skills-repo/skills/extra/SKILL.md",
			},
			{
				path: "skills/page/SKILL.md",
				source: "plugins/paradev/skills/page/SKILL.md",
			},
		]);
	});

	test("refuses an overlay file that shadows a plugin file", () => {
		const root = sourceRepo({
			"LICENSE.md": "MIT",
			"plugins/paradev/README.md": "a",
			"scripts/skills-repo/README.md": "b",
		});
		expect(() => skillsRepoFiles(root)).toThrow("both render to README.md");
	});
});

describe("published skills repo", () => {
	const repoRoot = path.resolve(import.meta.dir, "../../../../..");

	test("is a Claude Code marketplace whose one entry is the repo root", () => {
		const files = new Map(
			skillsRepoFiles(repoRoot).map((file) => [file.path, file.source]),
		);
		expect(files.get(".claude-plugin/marketplace.json")).toBe(
			"scripts/skills-repo/.claude-plugin/marketplace.json",
		);
		expect(files.get(".claude-plugin/plugin.json")).toBe(
			"plugins/paradev/.claude-plugin/plugin.json",
		);

		const read = (file: string) =>
			JSON.parse(fs.readFileSync(path.join(repoRoot, file), "utf8"));
		const plugin = read("plugins/paradev/.claude-plugin/plugin.json");
		const marketplace = read(
			"scripts/skills-repo/.claude-plugin/marketplace.json",
		);
		expect(marketplace.name).toBe(plugin.name);
		expect(marketplace.owner.name).toBeTruthy();
		expect(marketplace.description).toBeTruthy();
		expect(marketplace.plugins).toHaveLength(1);
		expect(marketplace.plugins[0]).toMatchObject({
			name: plugin.name,
			source: "./",
		});
		expect(marketplace.plugins[0].version).toBeUndefined();
	});
});

describe("renderSkillsRepo", () => {
	test("replaces everything but .git and keeps the executable bit", () => {
		const root = sourceRepo({
			"LICENSE.md": "MIT",
			"plugins/paradev/skills/x/run.sh": "#!/bin/sh\n",
		});
		fs.chmodSync(path.join(root, "plugins/paradev/skills/x/run.sh"), 0o755);
		const out = tempDir();
		fs.mkdirSync(path.join(out, ".git"));
		fs.writeFileSync(path.join(out, ".git", "HEAD"), "ref");
		fs.mkdirSync(path.join(out, "skills/old"), { recursive: true });
		fs.writeFileSync(path.join(out, "skills/old/SKILL.md"), "stale");

		renderSkillsRepo(root, out);

		expect(fs.readFileSync(path.join(out, ".git", "HEAD"), "utf8")).toBe("ref");
		expect(fs.existsSync(path.join(out, "skills/old"))).toBe(false);
		expect(fs.statSync(path.join(out, "skills/x/run.sh")).mode & 0o777).toBe(
			0o755,
		);
		expect(fs.statSync(path.join(out, "LICENSE.md")).mode & 0o777).toBe(0o644);
	});

	test("refuses a non-empty folder that is not a git checkout", () => {
		const root = sourceRepo({ "LICENSE.md": "MIT" });
		const out = tempDir();
		fs.writeFileSync(path.join(out, "keep.txt"), "mine");
		expect(() => renderSkillsRepo(root, out)).toThrow("is not a git checkout");
		expect(fs.existsSync(path.join(out, "keep.txt"))).toBe(true);
	});

	test("refuses to render into the source repository", () => {
		const root = sourceRepo({ "LICENSE.md": "MIT" });
		expect(() => renderSkillsRepo(root, root)).toThrow("contains the source");
		expect(() => renderSkillsRepo(root, path.dirname(root))).toThrow(
			"contains the source",
		);
	});
});
