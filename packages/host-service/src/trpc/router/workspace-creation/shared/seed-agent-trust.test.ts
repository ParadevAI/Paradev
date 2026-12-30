import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
	chmodSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../../../../db";
import * as schema from "../../../../db/schema";
import {
	inheritAgyWorktreeTrust,
	inheritGeminiWorktreeTrust,
	resolveTrustFamily,
	resolveTrustTarget,
	seedAgentFolderTrust,
	seedAgyFolderTrust,
	seedClaudeFolderTrust,
	seedCodexFolderTrust,
	seedGeminiFolderTrust,
} from "./seed-agent-trust";

function createTestDb(): HostDb {
	const db = drizzle(new Database(":memory:"), { schema });
	migrate(db, {
		migrationsFolder: resolve(import.meta.dir, "../../../../../drizzle"),
	});
	return db as unknown as HostDb;
}

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "seed-agent-trust-"));
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

describe("resolveTrustFamily", () => {
	test("matches by preset id", () => {
		expect(resolveTrustFamily({ presetId: "claude", command: "claude" })).toBe(
			"claude",
		);
		expect(resolveTrustFamily({ presetId: "codex", command: "codex" })).toBe(
			"codex",
		);
		expect(
			resolveTrustFamily({
				presetId: "agy",
				command: "agy --dangerously-skip-permissions",
			}),
		).toBe("agy");
	});

	test("matches custom presets by launch executable", () => {
		expect(
			resolveTrustFamily({
				presetId: "custom-abc",
				command: "/usr/local/bin/claude --verbose",
			}),
		).toBe("claude");
		expect(
			resolveTrustFamily({
				presetId: "custom-def",
				command: "C:\\tools\\codex.exe",
			}),
		).toBe("codex");
	});

	test("sees through env wrappers and inline assignments", () => {
		expect(
			resolveTrustFamily({
				presetId: "custom",
				command:
					"env CLAUDE_CONFIG_DIR=/p claude --dangerously-skip-permissions",
			}),
		).toBe("claude");
		expect(
			resolveTrustFamily({
				presetId: "custom",
				command: "/usr/bin/env",
				args: ["CODEX_HOME=/p", "A=1", "codex"],
			}),
		).toBe("codex");
		expect(
			resolveTrustFamily({
				presetId: "custom",
				command: "CLAUDE_CONFIG_DIR=/p claude",
			}),
		).toBe("claude");
		expect(
			resolveTrustFamily({ presetId: "custom", command: "env my-agent" }),
		).toBe(null);
	});

	test("keeps backslashes in a Windows path with arguments", () => {
		expect(
			resolveTrustFamily({
				presetId: "custom",
				command: "C:\\Users\\me\\claude.exe --resume",
			}),
		).toBe("claude");
	});

	test("returns null for providers without a known trust store", () => {
		expect(resolveTrustFamily({ presetId: "amp", command: "amp" })).toBe(null);
		expect(
			resolveTrustFamily({ presetId: "custom-xyz", command: "my-agent" }),
		).toBe(null);
	});
});

describe("seedClaudeFolderTrust", () => {
	test("creates the state file with the trusted entry", async () => {
		const file = join(dir, ".claude.json");
		await seedClaudeFolderTrust(file, "/tmp/session-a");
		const state = JSON.parse(readFileSync(file, "utf-8"));
		expect(state.projects["/tmp/session-a"].hasTrustDialogAccepted).toBe(true);
	});

	test("merges into existing state, preserving other keys", async () => {
		const file = join(dir, ".claude.json");
		writeFileSync(
			file,
			JSON.stringify({
				oauthAccount: { emailAddress: "x@y.z" },
				projects: {
					"/existing": { hasTrustDialogAccepted: true, allowedTools: ["Bash"] },
					"/tmp/session-b": { allowedTools: ["Edit"] },
				},
			}),
		);
		await seedClaudeFolderTrust(file, "/tmp/session-b");
		const state = JSON.parse(readFileSync(file, "utf-8"));
		expect(state.oauthAccount.emailAddress).toBe("x@y.z");
		expect(state.projects["/existing"].allowedTools).toEqual(["Bash"]);
		expect(state.projects["/tmp/session-b"]).toEqual({
			allowedTools: ["Edit"],
			hasTrustDialogAccepted: true,
		});
	});

	test("no-ops when the entry is already trusted", async () => {
		const file = join(dir, ".claude.json");
		const content = JSON.stringify({
			projects: { "/tmp/session-c": { hasTrustDialogAccepted: true } },
		});
		writeFileSync(file, content);
		await seedClaudeFolderTrust(file, "/tmp/session-c");
		expect(readFileSync(file, "utf-8")).toBe(content);
	});

	test("throws on a corrupt state file without clobbering it", async () => {
		const file = join(dir, ".claude.json");
		writeFileSync(file, "{not json");
		await expect(
			seedClaudeFolderTrust(file, "/tmp/session-d"),
		).rejects.toThrow();
		expect(readFileSync(file, "utf-8")).toBe("{not json");
	});

	test("skips when the config dir itself does not exist", async () => {
		const file = join(dir, "missing-profile", ".claude.json");
		await seedClaudeFolderTrust(file, "/tmp/session-e");
		expect(() => readFileSync(file, "utf-8")).toThrow();
	});

	test("preserves a tightened file mode across the rewrite", async () => {
		const file = join(dir, ".claude.json");
		writeFileSync(file, "{}");
		chmodSync(file, 0o600);
		await seedClaudeFolderTrust(file, "/tmp/session-f");
		expect(statSync(file).mode & 0o777).toBe(0o600);
	});

	test("creates a brand-new store owner-only", async () => {
		const file = join(dir, ".claude.json");
		await seedClaudeFolderTrust(file, "/tmp/session-g");
		expect(statSync(file).mode & 0o777).toBe(0o600);
	});

	test("writes through a symlinked state file instead of replacing it", async () => {
		const dotfiles = join(dir, "dotfiles-claude");
		const home = join(dir, "home");
		mkdirSync(dotfiles);
		mkdirSync(home);
		const real = join(dotfiles, ".claude.json");
		writeFileSync(real, JSON.stringify({ oauthAccount: { id: "a" } }));
		const file = join(home, ".claude.json");
		symlinkSync(real, file);

		await seedClaudeFolderTrust(file, "/tmp/session-link");

		expect(lstatSync(file).isSymbolicLink()).toBe(true);
		const state = JSON.parse(readFileSync(real, "utf-8"));
		expect(state.oauthAccount.id).toBe("a");
		expect(state.projects["/tmp/session-link"].hasTrustDialogAccepted).toBe(
			true,
		);
		expect(readdirSync(home)).toEqual([".claude.json"]);
	});
});

describe("seedAgentFolderTrust", () => {
	test("seeds the CLAUDE_CONFIG_DIR named by an env wrapper", async () => {
		const profile = join(dir, "second-profile");
		const session = join(dir, "session");
		mkdirSync(profile);
		mkdirSync(session);
		await seedAgentFolderTrust(createTestDb(), session, {
			presetId: "custom",
			command: "env",
			args: [`CLAUDE_CONFIG_DIR=${profile}`, "claude", "--verbose"],
			env: { CLAUDE_CONFIG_DIR: join(dir, "overridden") },
		});
		const state = JSON.parse(
			readFileSync(join(profile, ".claude.json"), "utf-8"),
		);
		expect(state.projects[realpathSync(session)].hasTrustDialogAccepted).toBe(
			true,
		);
	});

	test("reads a quoted CLAUDE_CONFIG_DIR from a raw command string", async () => {
		const profile = join(dir, "profile with spaces");
		const session = join(dir, "session");
		mkdirSync(profile);
		mkdirSync(session);
		await seedAgentFolderTrust(createTestDb(), session, {
			presetId: "custom",
			command: `env CLAUDE_CONFIG_DIR='${profile}' claude --verbose && true`,
			env: {},
		});
		const state = JSON.parse(
			readFileSync(join(profile, ".claude.json"), "utf-8"),
		);
		expect(state.projects[realpathSync(session)].hasTrustDialogAccepted).toBe(
			true,
		);
	});

	test("resolves a relative CLAUDE_CONFIG_DIR against the session folder", async () => {
		const session = join(dir, "session");
		mkdirSync(join(session, "profile"), { recursive: true });
		await seedAgentFolderTrust(createTestDb(), session, {
			presetId: "custom",
			command: "env CLAUDE_CONFIG_DIR=profile claude",
			env: {},
		});
		const state = JSON.parse(
			readFileSync(join(session, "profile", ".claude.json"), "utf-8"),
		);
		expect(state.projects[realpathSync(session)].hasTrustDialogAccepted).toBe(
			true,
		);
	});
});

describe("resolveTrustTarget", () => {
	test("expands variables and honours HOME set by the wrapper", () => {
		const target = (command: string) =>
			resolveTrustTarget(createTestDb(), {
				presetId: "custom",
				command,
				env: {},
			})?.file;
		expect(target('env CLAUDE_CONFIG_DIR="$HOME/agent-profile" claude')).toBe(
			join(`${process.env.HOME ?? ""}/agent-profile`, ".claude.json"),
		);
		expect(target("env HOME=/isolated claude")).toBe(
			join("/isolated", ".claude.json"),
		);
	});

	test("env -i and -u drop the inherited CLAUDE_CONFIG_DIR", () => {
		const target = (args: string[]) =>
			resolveTrustTarget(createTestDb(), {
				presetId: "claude",
				command: "env",
				args: [...args, "claude"],
				env: { CLAUDE_CONFIG_DIR: "/agent-profile" },
			})?.file;
		const defaultFile = join(homedir(), ".claude.json");
		expect(target([])).toBe(join("/agent-profile", ".claude.json"));
		expect(target(["-i"])).toBe(defaultFile);
		expect(target(["-u", "CLAUDE_CONFIG_DIR"])).toBe(defaultFile);
		expect(target(["--unset=CLAUDE_CONFIG_DIR"])).toBe(defaultFile);
		expect(target(["-uCLAUDE_CONFIG_DIR"])).toBe(defaultFile);
		expect(target(["-i", "CLAUDE_CONFIG_DIR=/p"])).toBe(
			join("/p", ".claude.json"),
		);
	});

	test("parses clustered env options", () => {
		const target = (args: string[]) =>
			resolveTrustTarget(createTestDb(), {
				presetId: "claude",
				command: "env",
				args: [...args, "CLAUDE_CONFIG_DIR=/p", "claude"],
				env: { CLAUDE_CONFIG_DIR: "/agent-profile" },
			})?.file;
		expect(target(["-iuCLAUDE_CONFIG_DIR"])).toBe(join("/p", ".claude.json"));
		expect(target(["-iu", "X"])).toBe(join("/p", ".claude.json"));
		expect(
			resolveTrustTarget(createTestDb(), {
				presetId: "custom",
				command: "env -iuCLAUDE_CONFIG_DIR claude",
				env: { CLAUDE_CONFIG_DIR: "/agent-profile" },
			})?.file,
		).toBe(join(homedir(), ".claude.json"));
	});

	test("reads env options from a raw command string", () => {
		const target = (command: string) =>
			resolveTrustTarget(createTestDb(), {
				presetId: "custom",
				command,
				env: { CLAUDE_CONFIG_DIR: "/agent-profile" },
			})?.file;
		const defaultFile = join(homedir(), ".claude.json");
		expect(target("env -u CLAUDE_CONFIG_DIR claude --verbose")).toBe(
			defaultFile,
		);
		expect(target("env --ignore-environment claude")).toBe(defaultFile);
		expect(target("env -uCLAUDE_CONFIG_DIR claude")).toBe(defaultFile);
		expect(target("env -i CLAUDE_CONFIG_DIR=/p claude")).toBe(
			join("/p", ".claude.json"),
		);
	});
});

describe("seedAgyFolderTrust", () => {
	test("appends to trustedWorkspaces, preserving other keys", async () => {
		const file = join(dir, "settings.json");
		writeFileSync(
			file,
			JSON.stringify({ trustedWorkspaces: ["/other"], theme: "dark" }),
		);
		await seedAgyFolderTrust(file, "/tmp/session-a");
		await seedAgyFolderTrust(file, "/tmp/session-a");
		expect(JSON.parse(readFileSync(file, "utf-8"))).toEqual({
			trustedWorkspaces: ["/other", "/tmp/session-a"],
			theme: "dark",
		});
	});

	test("leaves a never-set-up agy alone", async () => {
		await seedAgyFolderTrust(
			join(dir, "missing", "settings.json"),
			"/tmp/session-b",
		);
		expect(readdirSync(dir)).toEqual([]);
	});
});

describe("inheritAgyWorktreeTrust", () => {
	test("trusts a worktree only when its main checkout is trusted", async () => {
		const file = join(dir, "settings.json");
		writeFileSync(file, JSON.stringify({ trustedWorkspaces: ["/repo"] }));
		await inheritAgyWorktreeTrust(file, "/other-repo", "/worktrees/b");
		await inheritAgyWorktreeTrust(file, "/repo", "/worktrees/a");
		expect(JSON.parse(readFileSync(file, "utf-8"))).toEqual({
			trustedWorkspaces: ["/repo", "/worktrees/a"],
		});
	});
});

describe("Gemini folder trust", () => {
	const caseInsensitive =
		process.platform === "darwin" || process.platform === "win32";
	const key = (path: string) => (caseInsensitive ? path.toLowerCase() : path);
	const writeRules = (rules: Record<string, string>) => {
		const file = join(dir, "trustedFolders.json");
		writeFileSync(file, JSON.stringify(rules));
		return file;
	};
	const readRules = (file: string) => JSON.parse(readFileSync(file, "utf-8"));

	test("trusts a worktree only when its main checkout is trusted", async () => {
		const rules = { [key("/Code/Repo")]: "TRUST_FOLDER" };
		const file = writeRules(rules);
		await inheritGeminiWorktreeTrust(file, "/Code/Other", "/Worktrees/b");
		expect(readRules(file)).toEqual(rules);
		await inheritGeminiWorktreeTrust(file, "/Code/Repo", "/Worktrees/a");
		expect(readRules(file)).toEqual({
			...rules,
			[key("/Worktrees/a")]: "TRUST_FOLDER",
		});
	});

	test("honours a trusted parent of the main checkout", async () => {
		const file = writeRules({ "/code/sibling": "TRUST_PARENT" });
		await inheritGeminiWorktreeTrust(file, "/code/repo", "/worktrees/a");
		expect(readRules(file)["/worktrees/a"]).toBe("TRUST_FOLDER");
	});

	test("keeps an explicit distrust of the worktrees folder", async () => {
		const rules = { "/repo": "TRUST_FOLDER", "/worktrees": "DO_NOT_TRUST" };
		const file = writeRules(rules);
		await inheritGeminiWorktreeTrust(file, "/repo", "/worktrees/a");
		expect(readRules(file)).toEqual(rules);
	});

	test("leaves a never-set-up Gemini alone", async () => {
		await seedGeminiFolderTrust(
			join(dir, "missing", "trustedFolders.json"),
			"/tmp/session-a",
		);
		expect(readdirSync(dir)).toEqual([]);
	});

	test("reads the trust file location from the agent env", () => {
		const config = { presetId: "gemini", command: "gemini" };
		const db = createTestDb();
		expect(
			resolveTrustTarget(db, { ...config, env: { GEMINI_CLI_HOME: "/g" } }),
		).toEqual({
			family: "gemini",
			file: join("/g", ".gemini", "trustedFolders.json"),
		});
		expect(
			resolveTrustTarget(db, {
				...config,
				env: { GEMINI_CLI_TRUSTED_FOLDERS_PATH: "/g/trust.json" },
			}),
		).toEqual({ family: "gemini", file: "/g/trust.json" });
	});
});

describe("seedCodexFolderTrust", () => {
	test("creates config.toml with the trusted table", async () => {
		const file = join(dir, "config.toml");
		await seedCodexFolderTrust(file, "/tmp/session-a");
		expect(readFileSync(file, "utf-8")).toBe(
			'[projects."/tmp/session-a"]\ntrust_level = "trusted"\n',
		);
	});

	test("appends after existing content, preserving it", async () => {
		const file = join(dir, "config.toml");
		writeFileSync(
			file,
			'model = "gpt-5"\n\n[projects."/other"]\ntrust_level = "trusted"\n',
		);
		await seedCodexFolderTrust(file, "/tmp/session-b");
		expect(readFileSync(file, "utf-8")).toBe(
			'model = "gpt-5"\n\n[projects."/other"]\ntrust_level = "trusted"\n\n[projects."/tmp/session-b"]\ntrust_level = "trusted"\n',
		);
	});

	test("leaves an existing table for the path untouched", async () => {
		const file = join(dir, "config.toml");
		const content = '[projects."/tmp/session-c"]\ntrust_level = "untrusted"\n';
		writeFileSync(file, content);
		await seedCodexFolderTrust(file, "/tmp/session-c");
		expect(readFileSync(file, "utf-8")).toBe(content);
	});

	test("escapes quotes and backslashes in the path key", async () => {
		const file = join(dir, "config.toml");
		await seedCodexFolderTrust(file, '/tmp/we"ird\\path');
		expect(readFileSync(file, "utf-8")).toBe(
			'[projects."/tmp/we\\"ird\\\\path"]\ntrust_level = "trusted"\n',
		);
	});

	test("skips when the codex home does not exist", async () => {
		const file = join(dir, "missing-home", "config.toml");
		await seedCodexFolderTrust(file, "/tmp/session-d");
		expect(() => readFileSync(file, "utf-8")).toThrow();
	});

	test("detects an equivalent header with different spacing", async () => {
		const file = join(dir, "config.toml");
		const content =
			'[ projects . "/tmp/session-e" ]\ntrust_level = "untrusted"\n';
		writeFileSync(file, content);
		await seedCodexFolderTrust(file, "/tmp/session-e");
		expect(readFileSync(file, "utf-8")).toBe(content);
	});

	test("detects a literal-string header", async () => {
		const file = join(dir, "config.toml");
		const content =
			"[projects.'/tmp/session-f']\ntrust_level = \"untrusted\"\n";
		writeFileSync(file, content);
		await seedCodexFolderTrust(file, "/tmp/session-f");
		expect(readFileSync(file, "utf-8")).toBe(content);
	});

	test("detects a top-level dotted key", async () => {
		const file = join(dir, "config.toml");
		const content = 'projects."/tmp/session-g".trust_level = "untrusted"\n';
		writeFileSync(file, content);
		await seedCodexFolderTrust(file, "/tmp/session-g");
		expect(readFileSync(file, "utf-8")).toBe(content);
	});

	test("matches an escaped header against the raw path", async () => {
		const file = join(dir, "config.toml");
		const content =
			'[projects."/tmp/we\\"ird\\\\path"]\ntrust_level = "untrusted"\n';
		writeFileSync(file, content);
		await seedCodexFolderTrust(file, '/tmp/we"ird\\path');
		expect(readFileSync(file, "utf-8")).toBe(content);
	});

	test("still appends when only a different path is defined", async () => {
		const file = join(dir, "config.toml");
		writeFileSync(file, '[ projects . "/other" ]\ntrust_level = "trusted"\n');
		await seedCodexFolderTrust(file, "/tmp/session-h");
		expect(readFileSync(file, "utf-8")).toContain(
			'[projects."/tmp/session-h"]\ntrust_level = "trusted"\n',
		);
	});

	test("writes through a symlinked config.toml instead of replacing it", async () => {
		const dotfiles = join(dir, "dotfiles");
		const codexHome = join(dir, ".codex");
		mkdirSync(dotfiles);
		mkdirSync(codexHome);
		const real = join(dotfiles, "config.toml");
		writeFileSync(real, 'model = "gpt-5"\n');
		const file = join(codexHome, "config.toml");
		symlinkSync(real, file);

		await seedCodexFolderTrust(file, "/tmp/session-link");

		expect(lstatSync(file).isSymbolicLink()).toBe(true);
		expect(readFileSync(real, "utf-8")).toBe(
			'model = "gpt-5"\n\n[projects."/tmp/session-link"]\ntrust_level = "trusted"\n',
		);
		expect(readdirSync(codexHome)).toEqual(["config.toml"]);
	});
});
