import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import fs, {
	appendFileSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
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

function move(repairOnly = false): number {
	return moveClaudeProjectsAfterHomeMove({
		legacyHomeDir,
		homeDir,
		claudeConfigDirs: [root],
		operation: repairOnly ? "repair" : "move",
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

	it("moves and repairs projects stored through a symlinked projects folder", () => {
		const storage = path.join(root, "external");
		fs.renameSync(projectsDir, storage);
		symlinkSync(storage, projectsDir, "dir");
		const oldName = addProject(`${legacyHomeDir}/worktrees/app/main`);
		const newName = claudeProjectDirName(`${homeDir}/worktrees/app/main`);
		expect(move()).toBe(1);
		expect(readlinkSync(path.join(storage, oldName))).toBe(newName);
		const missing = claudeProjectDirName(`${homeDir}/worktrees/app/missing`);
		symlinkSync(
			claudeProjectDirName(`${legacyHomeDir}/worktrees/app/missing`),
			path.join(storage, missing),
		);
		expect(move(true)).toBe(1);
		expect(readdirSync(storage).sort()).toEqual([oldName, newName].sort());
	});

	it("keeps an external project accessible without moving its contents", () => {
		const target = path.join(root, "history");
		mkdirSync(target);
		writeFileSync(path.join(target, "session.jsonl"), "history");
		const oldPath = path.join(
			projectsDir,
			claudeProjectDirName(`${legacyHomeDir}/sessions/external`),
		);
		const current = path.join(
			projectsDir,
			claudeProjectDirName(`${homeDir}/sessions/external`),
		);
		symlinkSync("../history", oldPath, "dir");

		expect(move()).toBe(1);
		expect(readlinkSync(oldPath)).toBe("../history");
		expect(readFileSync(path.join(current, "session.jsonl"), "utf8")).toBe(
			"history",
		);
		expect(move(true)).toBe(0);
	});

	it("leaves a project that already exists under the new name", () => {
		addProject(`${legacyHomeDir}/worktrees/app/main`);
		const current = addProject(`${homeDir}/worktrees/app/main`);

		expect(move()).toBe(0);
		expect(existsSync(path.join(projectsDir, current))).toBe(true);
	});

	it("leaves a working link in place until its target disappears", () => {
		const oldName = addProject(`${legacyHomeDir}/worktrees/app/main`);
		const old = path.join(projectsDir, oldName);
		const current = path.join(
			projectsDir,
			claudeProjectDirName(`${homeDir}/worktrees/app/main`),
		);
		writeFileSync(path.join(old, "session.jsonl"), "history");
		symlinkSync(oldName, current);
		const link = lstatSync(current);

		expect(move(true)).toBe(0);
		expect(lstatSync(current).ino).toBe(link.ino);
		expect(readlinkSync(current)).toBe(oldName);
		appendFileSync(path.join(current, "session.jsonl"), " resumed");
		expect(readFileSync(path.join(old, "session.jsonl"), "utf8")).toBe(
			"history resumed",
		);

		rmSync(old, { recursive: true });
		expect(move(true)).toBe(1);
		mkdirSync(current);
		expect(move(true)).toBe(0);
		expect(lstatSync(current).isDirectory()).toBe(true);
	});

	it("keeps a readable project accessible when the directory cannot be renamed", () => {
		const name = addProject(`${legacyHomeDir}/worktrees/mounted`);
		const old = path.join(projectsDir, name);
		const current = path.join(
			projectsDir,
			claudeProjectDirName(`${homeDir}/worktrees/mounted`),
		);
		writeFileSync(path.join(old, "session.jsonl"), "history");
		const rename = fs.renameSync;
		const spy = spyOn(fs, "renameSync").mockImplementation((from, to) => {
			if (from === old)
				throw Object.assign(new Error("mount point"), { code: "EBUSY" });
			rename(from, to);
		});
		try {
			move();
			expect(readFileSync(path.join(current, "session.jsonl"), "utf8")).toBe(
				"history",
			);
			move(true);
			expect(readlinkSync(current)).toBe(name);
			expect(readdirSync(projectsDir)).toHaveLength(2);
		} finally {
			spy.mockRestore();
		}
	});

	it("retries a failed reverse link on boot without rolling back current writes", () => {
		const oldName = addProject(`${legacyHomeDir}/worktrees/app/main`);
		writeFileSync(path.join(projectsDir, oldName, "session.jsonl"), "{}");
		const newName = claudeProjectDirName(`${homeDir}/worktrees/app/main`);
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

		const current = path.join(projectsDir, newName, "session.jsonl");
		appendFileSync(current, "\nnew");
		expect(move(true)).toBe(1);
		expect(readlinkSync(path.join(projectsDir, oldName))).toBe(newName);
		expect(
			readFileSync(path.join(projectsDir, oldName, "session.jsonl"), "utf8"),
		).toBe("{}\nnew");
		expect(readdirSync(projectsDir)).toHaveLength(2);
	});

	it("leaves both directories when an old session recreated its folder", () => {
		const oldName = addProject(`${legacyHomeDir}/worktrees/app/main`);
		const newName = claudeProjectDirName(`${homeDir}/worktrees/app/main`);
		const oldPath = path.join(projectsDir, oldName);
		writeFileSync(path.join(oldPath, "session.jsonl"), "history");
		const spy = spyOn(fs, "symlinkSync").mockImplementation(() => {
			mkdirSync(oldPath);
			writeFileSync(path.join(oldPath, "session.jsonl"), "other");
			throw new Error("EEXIST");
		});
		try {
			expect(move()).toBe(0);
		} finally {
			spy.mockRestore();
		}
		expect(move(true)).toBe(0);
		expect(readFileSync(path.join(oldPath, "session.jsonl"), "utf8")).toBe(
			"other",
		);
		expect(
			readFileSync(path.join(projectsDir, newName, "session.jsonl"), "utf8"),
		).toBe("history");
		expect(readdirSync(projectsDir).sort()).toEqual([oldName, newName].sort());
	});

	it("does not infer a move from a current directory alone", () => {
		addProject(`${homeDir}/worktrees/app/main`);
		expect(move(true)).toBe(0);
		expect(readdirSync(projectsDir)).toHaveLength(1);
	});

	it("leaves a dangling link chain through a foreign legacy link", () => {
		const oldName = claudeProjectDirName(`${legacyHomeDir}/worktrees/app/main`);
		const newName = claudeProjectDirName(`${homeDir}/worktrees/app/main`);
		symlinkSync("foreign", path.join(projectsDir, oldName));
		symlinkSync(oldName, path.join(projectsDir, newName));
		expect(move(true)).toBe(0);
		expect(readlinkSync(path.join(projectsDir, newName))).toBe(oldName);
		expect(readlinkSync(path.join(projectsDir, oldName))).toBe("foreign");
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
