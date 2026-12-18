import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import fs, {
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readlinkSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
	claudeProjectDirName,
	moveClaudeProjectsAfterHomeMove,
} from "./claude-project-links";

let root: string;
let projectsDir: string;
const legacyHomeDir = "/Users/me/.superset";
const homeDir = "/Users/me/.paradev";

beforeEach(() => {
	root = mkdtempSync(path.join(tmpdir(), "claude-links-"));
	projectsDir = path.join(root, "projects");
	mkdirSync(projectsDir);
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

function addProject(worktreePath: string): string {
	const name = claudeProjectDirName(worktreePath);
	mkdirSync(path.join(projectsDir, name));
	return name;
}

function move(): number {
	return moveClaudeProjectsAfterHomeMove({
		legacyHomeDir,
		homeDir,
		claudeConfigDirs: [root],
	});
}

describe("moveClaudeProjectsAfterHomeMove", () => {
	it("moves each old worktree project to its new name", () => {
		const worktree = addProject(`${legacyHomeDir}/worktrees/app/main`);
		const subdir = addProject(`${legacyHomeDir}/worktrees/app/main/apps/web`);
		const session = addProject(`${legacyHomeDir}/sessions/scratch`);
		addProject("/Users/me/code/app");
		addProject(`${legacyHomeDir}/worktrees/${"x".repeat(220)}`);

		expect(move()).toBe(3);
		for (const [oldName, newPath] of [
			[worktree, `${homeDir}/worktrees/app/main`],
			[subdir, `${homeDir}/worktrees/app/main/apps/web`],
			[session, `${homeDir}/sessions/scratch`],
		]) {
			const newName = claudeProjectDirName(newPath);
			expect(lstatSync(path.join(projectsDir, newName)).isDirectory()).toBe(
				true,
			);
			expect(readlinkSync(path.join(projectsDir, oldName))).toBe(newName);
		}
		expect(readdirSync(projectsDir)).toHaveLength(8);
		expect(move()).toBe(0);
	});

	it("leaves a project that already exists under the new name", () => {
		addProject(`${legacyHomeDir}/worktrees/app/main`);
		const current = addProject(`${homeDir}/worktrees/app/main`);

		expect(move()).toBe(0);
		expect(existsSync(path.join(projectsDir, current))).toBe(true);
	});

	it("moves a project that an earlier build linked under its new name", () => {
		const oldName = addProject(`${legacyHomeDir}/worktrees/app/main`);
		writeFileSync(path.join(projectsDir, oldName, "session.jsonl"), "{}");
		const newName = claudeProjectDirName(`${homeDir}/worktrees/app/main`);
		symlinkSync(oldName, path.join(projectsDir, newName));

		expect(move()).toBe(1);
		expect(lstatSync(path.join(projectsDir, newName)).isDirectory()).toBe(true);
		expect(existsSync(path.join(projectsDir, newName, "session.jsonl"))).toBe(
			true,
		);
		expect(readlinkSync(path.join(projectsDir, oldName))).toBe(newName);
	});

	it("leaves a project as it was when its old name cannot be linked", () => {
		const oldName = addProject(`${legacyHomeDir}/worktrees/app/main`);
		writeFileSync(path.join(projectsDir, oldName, "session.jsonl"), "{}");
		const newName = claudeProjectDirName(`${homeDir}/worktrees/app/main`);
		symlinkSync(oldName, path.join(projectsDir, newName));
		const symlink = fs.symlinkSync;
		const spy = spyOn(fs, "symlinkSync").mockImplementation(
			(target, file, type) => {
				if (target === newName) throw new Error("disk full");
				symlink(target, file, type);
			},
		);
		try {
			expect(move()).toBe(0);
		} finally {
			spy.mockRestore();
		}

		expect(readlinkSync(path.join(projectsDir, newName))).toBe(oldName);
		expect(lstatSync(path.join(projectsDir, oldName)).isDirectory()).toBe(true);
		expect(existsSync(path.join(projectsDir, oldName, "session.jsonl"))).toBe(
			true,
		);
	});

	it("leaves a link under the new name that it did not make", () => {
		const oldName = addProject(`${legacyHomeDir}/worktrees/app/main`);
		const newName = claudeProjectDirName(`${homeDir}/worktrees/app/main`);
		symlinkSync("elsewhere", path.join(projectsDir, newName));

		expect(move()).toBe(0);
		expect(readlinkSync(path.join(projectsDir, newName))).toBe("elsewhere");
		expect(lstatSync(path.join(projectsDir, oldName)).isDirectory()).toBe(true);
	});

	it("removes a link that an earlier build left to a deleted project", () => {
		const oldName = claudeProjectDirName(`${legacyHomeDir}/worktrees/app/main`);
		const newName = claudeProjectDirName(`${homeDir}/worktrees/app/main`);
		symlinkSync(oldName, path.join(projectsDir, newName));

		expect(move()).toBe(1);
		expect(readdirSync(projectsDir)).toEqual([]);
	});
});
