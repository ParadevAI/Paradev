import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { execFileSync } from "node:child_process";
import {
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readlinkSync,
	realpathSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { claudeProjectDirName } from "@superset/agent-setup/claude-project-links";
import { runMigrations } from "@superset/shared/sqlite-migrations";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "../../db/schema.ts";
import { applyLegacyHomeMove } from "./legacy-home-paths";

const MIGRATIONS = resolve(import.meta.dir, "../../../drizzle");

let appHome: string;
const { HOME, CLAUDE_CONFIG_DIR } = process.env;

beforeEach(() => {
	appHome = mkdtempSync(join(tmpdir(), "host-legacy-home-"));
	process.env.HOME = appHome;
	delete process.env.CLAUDE_CONFIG_DIR;
});

afterEach(() => {
	rmSync(appHome, { recursive: true, force: true });
	process.env.HOME = HOME;
	if (CLAUDE_CONFIG_DIR !== undefined) {
		process.env.CLAUDE_CONFIG_DIR = CLAUDE_CONFIG_DIR;
	}
});

describe("applyLegacyHomeMove", () => {
	it("rewrites host.db paths under the moved home", async () => {
		const sqlite = new Database(":memory:");
		const db = drizzle(sqlite, { schema });
		runMigrations(db, MIGRATIONS);
		db.insert(schema.projects)
			.values({ id: "p1", repoPath: "/u/.superset/projects/app" })
			.run();
		db.insert(schema.workspaces)
			.values({
				id: "w1",
				projectId: "p1",
				worktreePath: "/u/.superset/worktrees/app/main",
				branch: "main",
			})
			.run();
		writeFileSync(
			join(appHome, "legacy-home-move.json"),
			JSON.stringify({ from: "/u/.superset", to: "/u/.paradev" }),
		);

		await applyLegacyHomeMove(db, appHome);

		expect(db.select().from(schema.projects).get()?.repoPath).toBe(
			"/u/.paradev/projects/app",
		);
		expect(db.select().from(schema.workspaces).get()?.worktreePath).toBe(
			"/u/.paradev/worktrees/app/main",
		);
	});

	it("repairs git records left on the legacy home after the rows moved", async () => {
		const root = realpathSync(appHome);
		const legacy = join(root, "legacy");
		const home = join(root, "home");
		const repo = join(root, "repo");
		const git = (...args: string[]) =>
			execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" });
		mkdirSync(repo);
		git("init", "-q");
		git(
			"-c",
			"user.email=t@t",
			"-c",
			"user.name=t",
			"commit",
			"-q",
			"--allow-empty",
			"-m",
			"x",
		);
		git("worktree", "add", "-q", join(legacy, "worktrees", "wt"));
		mkdirSync(home);
		renameSync(join(legacy, "worktrees"), join(home, "worktrees"));
		const worktreePath = join(home, "worktrees", "wt");

		const sqlite = new Database(":memory:");
		const db = drizzle(sqlite, { schema });
		runMigrations(db, MIGRATIONS);
		db.insert(schema.projects).values({ id: "p1", repoPath: repo }).run();
		db.insert(schema.workspaces)
			.values({ id: "w1", projectId: "p1", worktreePath, branch: "wt" })
			.run();
		writeFileSync(
			join(home, "legacy-home-move.json"),
			JSON.stringify({ from: legacy, to: home }),
		);

		await applyLegacyHomeMove(db, home);

		expect(git("worktree", "list", "--porcelain")).toContain(
			`worktree ${worktreePath}`,
		);
	});

	it("repairs external Claude accounts selected before restart", async () => {
		const db = drizzle(new Database(":memory:"), { schema });
		runMigrations(db, MIGRATIONS);
		writeFileSync(
			join(appHome, "legacy-home-move.json"),
			JSON.stringify({ from: "/u/.superset", to: "/u/.paradev" }),
		);
		const legacy = join(appHome, "legacy-profile");
		const selected = join(appHome, "selected-profile");
		db.insert(schema.hostSettings)
			.values({ id: 1, defaultClaudeConfigDir: legacy })
			.run();
		mkdirSync(join(appHome, "state"));
		writeFileSync(
			join(appHome, "state", "default-claude-config-dir"),
			selected,
		);
		const oldName = claudeProjectDirName("/u/.superset/worktrees/app/main");
		const newName = claudeProjectDirName("/u/.paradev/worktrees/app/main");
		const roots = [legacy, selected].map((dir) => join(dir, "projects"));
		for (const root of roots) {
			mkdirSync(root, { recursive: true });
			symlinkSync(oldName, join(root, newName));
		}
		await applyLegacyHomeMove(db, appHome);
		for (const root of roots) {
			expect(
				lstatSync(join(root, newName), { throwIfNoEntry: false }),
			).toBeUndefined();
		}
	});

	it("moves Claude project folders that an earlier build linked", async () => {
		const sqlite = new Database(":memory:");
		const db = drizzle(sqlite, { schema });
		runMigrations(db, MIGRATIONS);
		writeFileSync(
			join(appHome, "legacy-home-move.json"),
			JSON.stringify({ from: "/u/.superset", to: "/u/.paradev" }),
		);
		const projects = join(appHome, ".claude", "projects");
		const oldName = claudeProjectDirName("/u/.superset/worktrees/app/main");
		const newName = claudeProjectDirName("/u/.paradev/worktrees/app/main");
		mkdirSync(join(projects, oldName), { recursive: true });
		mkdirSync(join(projects, `${oldName}-unlinked`));
		symlinkSync(oldName, join(projects, newName));

		await applyLegacyHomeMove(db, appHome);
		await applyLegacyHomeMove(db, appHome);

		expect(lstatSync(join(projects, `${oldName}-unlinked`)).isDirectory()).toBe(
			true,
		);
		expect(lstatSync(join(projects, newName)).isDirectory()).toBe(true);
		expect(readlinkSync(join(projects, oldName))).toBe(newName);
	});
});
