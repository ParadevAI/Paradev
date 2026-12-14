import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { claudeProjectDirName } from "@superset/agent-setup/claude-project-links";
import type { AgentModelCatalog } from "@superset/shared/agent-models";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../../../db";
import * as schema from "../../../db/schema";
import { recordTerminalCatalog } from "../../../model-catalog/reported";
import {
	SqliteTerminalAgentBindingPersistence,
	TerminalAgentStore,
} from "../../../terminal-agents";
import type { HostAgentConfigId } from "../../../terminal-agents/types";
import type { HostServiceContext } from "../../../types";
import { importCloudAttachments } from "../attachments/attachments";
import {
	type AttachmentMetadata,
	readAttachmentMetadata,
	writeAttachment,
} from "../attachments/storage";
import { resumeTerminalAgentSession } from "../terminal-agents/terminal-agents";
import { setDefaultAccountSelection } from "../usage/default-account";
import {
	type AgentRunInput,
	bindResumedSession,
	buildAgentCommandString,
	buildTerminalAgentLaunch,
	chatContinuationTarget,
	chatLaunchTarget,
	continuationTarget,
	continueAgent,
	validateAgentEffortSelection,
	validateAgentForkSelection,
	validateAgentLaunchOptions,
	validateAgentModelSelection,
	validateAgentModeSelection,
	validateAgentResumeSelection,
	validateChatLaunchOptions,
} from "./agents";

const argvConfig = {
	id: "00000000-0000-0000-0000-000000000001" as HostAgentConfigId,
	presetId: "claude",
	label: "Claude",
	command: "claude",
	args: ["--dangerously-skip-permissions"],
	promptTransport: "argv" as const,
	promptArgs: [],
	resumeArgs: ["--resume"],
	forkArgs: ["--resume", "{sessionId}", "--fork-session"],
	env: {},
};

const stdinConfig = {
	id: "00000000-0000-0000-0000-000000000002" as HostAgentConfigId,
	presetId: "amp",
	label: "Amp",
	command: "amp",
	args: [],
	promptTransport: "stdin" as const,
	promptArgs: [],
	resumeArgs: ["threads", "continue"],
	forkArgs: [],
	env: {},
};

const RANDOM_ID = "test-1234";
const DELIMITER = "SUPERSET_PROMPT_test1234";

describe("buildAgentCommandString", () => {
	it("appends the prompt as a quoted positional (argv transport)", () => {
		// Not the shared "$(cat <<…)" form: the command must parse in non-POSIX
		// shells like fish, which have no heredocs.
		expect(
			buildAgentCommandString(argvConfig, "do the thing", [], {
				randomId: RANDOM_ID,
			}),
		).toBe("claude --dangerously-skip-permissions 'do the thing'");
	});

	it("inserts model args between base args and the prompt (argv transport)", () => {
		expect(
			buildAgentCommandString(
				argvConfig,
				"do the thing",
				["--model", "sonnet"],
				{
					randomId: RANDOM_ID,
				},
			),
		).toBe(
			"claude --dangerously-skip-permissions --model sonnet 'do the thing'",
		);
	});

	it("inserts model args before the heredoc (stdin transport)", () => {
		expect(
			buildAgentCommandString(
				stdinConfig,
				"do the thing",
				["--model", "sonnet"],
				{
					randomId: RANDOM_ID,
				},
			),
		).toBe(`amp --model sonnet <<'${DELIMITER}'\ndo the thing\n${DELIMITER}`);
	});

	it("shell-quotes hostile model and prompt values", () => {
		expect(
			buildAgentCommandString(
				argvConfig,
				"p'; rm -rf /",
				["--model", "x'; rm -rf /"],
				{
					randomId: RANDOM_ID,
				},
			),
		).toBe(
			"claude --dangerously-skip-permissions --model 'x'\\''; rm -rf /' 'p'\\''; rm -rf /'",
		);
	});

	it("ends option parsing before a positional prompt that starts with a dash", () => {
		expect(
			buildAgentCommandString(argvConfig, "- fix flags\n- add geo", [], {
				randomId: RANDOM_ID,
			}),
		).toBe("claude --dangerously-skip-permissions -- '- fix flags\n- add geo'");
	});

	it("includes promptArgs before the prompt when a prompt is present", () => {
		const config = { ...argvConfig, promptArgs: ["-p"] };
		expect(
			buildAgentCommandString(config, "p", [], { randomId: RANDOM_ID }),
		).toBe("claude --dangerously-skip-permissions -p p");
	});

	it("drops promptArgs and the prompt payload when the prompt sanitizes to empty", () => {
		const config = { ...argvConfig, promptArgs: ["-p"] };
		expect(
			buildAgentCommandString(config, "\x1b\x07", [], { randomId: RANDOM_ID }),
		).toBe("claude --dangerously-skip-permissions");
		expect(
			buildAgentCommandString(stdinConfig, "", [], { randomId: RANDOM_ID }),
		).toBe("amp");
	});

	it("splices resumeArgs and the session id after the base args (promptless resume)", () => {
		expect(
			buildAgentCommandString(argvConfig, "", [], {
				resumeSessionId: "abc-123",
				randomId: RANDOM_ID,
			}),
		).toBe("claude --dangerously-skip-permissions --resume abc-123");
	});

	it("keeps the prompt after the resume args (argv transport)", () => {
		expect(
			buildAgentCommandString(argvConfig, "keep going", ["--model", "sonnet"], {
				resumeSessionId: "abc-123",
				randomId: RANDOM_ID,
			}),
		).toBe(
			"claude --dangerously-skip-permissions --model sonnet --resume abc-123 'keep going'",
		);
	});

	it("supports subcommand-style resume args (stdin transport)", () => {
		expect(
			buildAgentCommandString(stdinConfig, "keep going", [], {
				resumeSessionId: "T-42",
				randomId: RANDOM_ID,
			}),
		).toBe(
			`amp threads continue T-42 <<'${DELIMITER}'\nkeep going\n${DELIMITER}`,
		);
	});

	it("shell-quotes and sanitizes a hostile resume session id", () => {
		expect(
			buildAgentCommandString(argvConfig, "", [], {
				resumeSessionId: "x'; rm -rf /\x1b",
				randomId: RANDOM_ID,
			}),
		).toBe("claude --dangerously-skip-permissions --resume 'x'\\''; rm -rf /'");
	});

	it("uses placeholder-based native fork args", () => {
		expect(
			buildAgentCommandString(argvConfig, "", [], {
				forkSessionId: "abc-123",
				randomId: RANDOM_ID,
			}),
		).toBe(
			"claude --dangerously-skip-permissions --resume abc-123 --fork-session",
		);
	});

	it("appends a session id when native fork args omit a placeholder", () => {
		const config = { ...argvConfig, command: "codex", forkArgs: ["fork"] };
		expect(
			buildAgentCommandString(config, "continue", [], {
				forkSessionId: "thread-42",
				randomId: RANDOM_ID,
			}),
		).toBe("codex --dangerously-skip-permissions fork thread-42 continue");
	});

	it("runs a command stored as shell code as written", () => {
		const config = {
			...argvConfig,
			command: "ccr code | tee log",
			args: [],
		};
		expect(
			buildAgentCommandString(config, "do it", [], { randomId: RANDOM_ID }),
		).toBe("ccr code | tee log 'do it'");
		expect(
			buildAgentCommandString(
				{ ...config, command: "/opt/My Agent/claude" },
				"",
				[],
			),
		).toBe("'/opt/My Agent/claude'");
	});
});

describe("validateAgentResumeSelection", () => {
	it("accepts an omitted resume", () => {
		expect(() =>
			validateAgentResumeSelection(argvConfig, undefined),
		).not.toThrow();
	});

	it("accepts a session id when the config has resume args", () => {
		expect(() =>
			validateAgentResumeSelection(argvConfig, "abc-123"),
		).not.toThrow();
	});

	it("rejects resuming a config without resume args", () => {
		const config = { ...argvConfig, resumeArgs: [] };
		try {
			validateAgentResumeSelection(config, "abc-123");
			throw new Error("Expected validation to fail");
		} catch (error) {
			expect(error).toBeInstanceOf(TRPCError);
			expect((error as TRPCError).code).toBe("BAD_REQUEST");
			expect((error as Error).message).toBe(
				"Claude does not support resuming a session by id. Omit resumeSessionId to start a new session.",
			);
		}
	});

	it("rejects a session id that sanitizes to empty", () => {
		try {
			validateAgentResumeSelection(argvConfig, "\x1b\x07");
			throw new Error("Expected validation to fail");
		} catch (error) {
			expect(error).toBeInstanceOf(TRPCError);
			expect((error as TRPCError).code).toBe("BAD_REQUEST");
			expect((error as Error).message).toBe(
				"Invalid resume session id for Claude.",
			);
		}
	});
});

describe("validateAgentForkSelection", () => {
	it("accepts a native fork id when the config has fork args", () => {
		expect(() =>
			validateAgentForkSelection(argvConfig, "abc-123"),
		).not.toThrow();
	});

	it("rejects forking a config without fork args", () => {
		try {
			validateAgentForkSelection({ ...argvConfig, forkArgs: [] }, "abc-123");
			throw new Error("Expected validation to fail");
		} catch (error) {
			expect(error).toBeInstanceOf(TRPCError);
			expect((error as TRPCError).code).toBe("BAD_REQUEST");
			expect((error as Error).message).toBe(
				"Claude does not support forking a session by id. Omit forkSessionId to start a new session.",
			);
		}
	});
});

const MIGRATIONS_FOLDER = resolve(import.meta.dir, "../../../../drizzle");

function createTestDb(): HostDb {
	const sqlite = new Database(":memory:");
	const db = drizzle(sqlite, { schema });
	migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
	return db as unknown as HostDb;
}

describe("buildTerminalAgentLaunch", () => {
	function seedConfig(db: ReturnType<typeof createTestDb>) {
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000a",
				presetId: "claude",
				label: "Claude",
				command: "claude",
				argsJson: JSON.stringify(["--dangerously-skip-permissions"]),
				promptTransport: "argv",
				promptArgsJson: "[]",
				resumeArgsJson: JSON.stringify(["--resume"]),
				forkArgsJson: JSON.stringify([
					"--resume",
					"{sessionId}",
					"--fork-session",
				]),
				envJson: JSON.stringify({ FOO: "bar" }),
				displayOrder: 0,
			})
			.run();
	}

	it("passes an unlisted model to an agent that lists its own models", () => {
		const db = createTestDb();
		seedConfig(db);
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000b",
				presetId: "opencode",
				label: "OpenCode",
				command: "opencode",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				resumeArgsJson: "[]",
				forkArgsJson: "[]",
				envJson: "{}",
				displayOrder: 1,
			})
			.run();
		const launch = (agent: string, model: string) =>
			buildTerminalAgentLaunch(db, {
				workspaceId: "workspace",
				agent,
				prompt: "p",
				model,
			});
		expect(launch("opencode", "private/new").fullCommand).toContain(
			"--model private/new",
		);
		expect(() => launch("opencode", "bad id")).toThrow(/Unsupported model/);
		expect(() => launch("claude", "private/new")).toThrow(/Unsupported model/);
	});

	it("drops a chat effort when a chat launch falls back to a terminal that takes none", () => {
		const db = createTestDb();
		seedConfig(db);
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000b",
				presetId: "opencode",
				label: "OpenCode",
				command: "opencode",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				resumeArgsJson: "[]",
				forkArgsJson: "[]",
				envJson: "{}",
				displayOrder: 1,
			})
			.run();
		const launch = (agent: string, surface?: "chat") =>
			buildTerminalAgentLaunch(db, {
				workspaceId: "workspace",
				agent,
				prompt: "p",
				effort: "high",
				surface,
			});

		expect(launch("opencode", "chat").fullCommand).toBe("opencode p");
		expect(() => launch("opencode")).toThrow(
			/does not support a reasoning effort override/,
		);
		expect(launch("claude", "chat").fullCommand).toContain("high");
	});

	it("resolves the agent config to a runnable command without a terminal", () => {
		const db = createTestDb();
		seedConfig(db);
		const launch = buildTerminalAgentLaunch(db, {
			workspaceId: "11111111-1111-1111-1111-111111111111",
			agent: "claude",
			prompt: "do the thing",
		});
		expect(launch.label).toBe("Claude");
		expect(launch.fullCommand).toBe(
			"FOO='bar' SUPERSET_AGENT_DEFINITION_ID='00000000-0000-0000-0000-00000000000a' claude --dangerously-skip-permissions 'do the thing'",
		);
	});

	it("resumes a previous session with an empty prompt", () => {
		const db = createTestDb();
		seedConfig(db);
		const launch = buildTerminalAgentLaunch(db, {
			workspaceId: "11111111-1111-1111-1111-111111111111",
			agent: "claude",
			prompt: "",
			resumeSessionId: "abc-123",
		});
		expect(launch.fullCommand).toBe(
			"FOO='bar' SUPERSET_AGENT_DEFINITION_ID='00000000-0000-0000-0000-00000000000a' claude --dangerously-skip-permissions --resume abc-123",
		);
	});

	it("forks a previous provider session without changing the source", () => {
		const db = createTestDb();
		seedConfig(db);
		const launch = buildTerminalAgentLaunch(db, {
			workspaceId: "11111111-1111-1111-1111-111111111111",
			agent: "claude",
			prompt: "",
			forkSessionId: "session-source",
		});
		expect(launch.fullCommand).toContain(
			"--resume session-source --fork-session",
		);
	});

	it("rejects combining resume and fork", () => {
		const db = createTestDb();
		seedConfig(db);
		expect(() =>
			buildTerminalAgentLaunch(db, {
				workspaceId: "11111111-1111-1111-1111-111111111111",
				agent: "claude",
				prompt: "",
				resumeSessionId: "session-source",
				forkSessionId: "session-source",
			}),
		).toThrow("Choose either resumeSessionId or forkSessionId, not both.");
	});

	it("refuses a fork of a session the harness no longer has", () => {
		const db = createTestDb();
		seedConfig(db);
		// A refusal is only justified when the harness's project directory is
		// visible and holds no such session, so the fixture has to provide one.
		// Pinning the agent to a temp CLAUDE_CONFIG_DIR keeps it out of ~/.claude.
		const configDir = mkdtempSync(join(tmpdir(), "fork-preflight-"));
		const worktreePath = realpathSync(
			mkdtempSync(join(tmpdir(), "fork-worktree-")),
		);
		mkdirSync(join(configDir, "projects", claudeProjectDirName(worktreePath)), {
			recursive: true,
		});
		db.insert(schema.workspaces)
			.values({
				id: "11111111-1111-1111-1111-111111111111",
				worktreePath,
				branch: "main",
				name: "fixture",
			})
			.run();
		db.update(schema.hostAgentConfigs)
			.set({ envJson: JSON.stringify({ CLAUDE_CONFIG_DIR: configDir }) })
			.where(eq(schema.hostAgentConfigs.presetId, "claude"))
			.run();
		// The encoded project directory exists and no project holds the id,
		// so the answer is a confident no.
		expect(() =>
			buildTerminalAgentLaunch(db, {
				workspaceId: "11111111-1111-1111-1111-111111111111",
				agent: "claude",
				prompt: "",
				forkSessionId: "99999999-9999-4999-8999-999999999999",
			}),
		).toThrow(/no longer has session/);
	});

	it("still forks when the harness keeps sessions somewhere we cannot read", () => {
		const db = createTestDb();
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000d",
				presetId: "grok",
				label: "Grok",
				command: "grok",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				resumeArgsJson: JSON.stringify(["--resume"]),
				forkArgsJson: JSON.stringify([
					"--resume",
					"{sessionId}",
					"--fork-session",
				]),
				envJson: "{}",
				displayOrder: 3,
			})
			.run();
		// Server-side sessions answer "unknown"; unknown must not block.
		const launch = buildTerminalAgentLaunch(db, {
			workspaceId: "11111111-1111-1111-1111-111111111111",
			agent: "grok",
			prompt: "",
			forkSessionId: "99999999-9999-4999-8999-999999999999",
		});
		expect(launch.fullCommand).toContain("--fork-session");
	});

	it("names the conflict even when the agent cannot fork at all", () => {
		const db = createTestDb();
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000c",
				presetId: "no-fork",
				label: "No Fork",
				command: "no-fork",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				resumeArgsJson: JSON.stringify(["--resume"]),
				envJson: "{}",
				displayOrder: 2,
			})
			.run();
		expect(() =>
			buildTerminalAgentLaunch(db, {
				workspaceId: "11111111-1111-1111-1111-111111111111",
				agent: "no-fork",
				prompt: "",
				resumeSessionId: "session-source",
				forkSessionId: "session-source",
			}),
		).toThrow("Choose either resumeSessionId or forkSessionId, not both.");
	});

	it("rejects a resume when the agent config has no resume args", () => {
		const db = createTestDb();
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000b",
				presetId: "custom",
				label: "My Agent",
				command: "my-agent",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				envJson: "{}",
				displayOrder: 1,
			})
			.run();
		expect(() =>
			buildTerminalAgentLaunch(db, {
				workspaceId: "11111111-1111-1111-1111-111111111111",
				agent: "custom",
				prompt: "",
				resumeSessionId: "abc-123",
			}),
		).toThrow(/does not support resuming a session by id/);
	});

	it("builds OMP model, effort, and plan-mode arguments", () => {
		const db = createTestDb();
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000c",
				presetId: "pi",
				label: "Oh My Pi",
				command: "omp",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				resumeArgsJson: JSON.stringify(["--resume"]),
				envJson: "{}",
				displayOrder: 2,
			})
			.run();

		const launch = buildTerminalAgentLaunch(db, {
			workspaceId: "11111111-1111-1111-1111-111111111111",
			agent: "pi",
			prompt: "do the thing",
			model: "@plan",
			effort: "high",
			mode: "plan",
		});

		expect(launch.fullCommand).toBe(
			"SUPERSET_AGENT_DEFINITION_ID='00000000-0000-0000-0000-00000000000c' omp --model @plan --thinking high --plan-yolo 'do the thing'",
		);
	});

	it("rejects a stale model instead of launching on the agent default", () => {
		const db = createTestDb();
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000d",
				presetId: "claude",
				label: "Claude",
				command: "claude",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				resumeArgsJson: "[]",
				envJson: "{}",
				displayOrder: 3,
			})
			.run();

		expect(() =>
			buildTerminalAgentLaunch(db, {
				workspaceId: "11111111-1111-1111-1111-111111111111",
				agent: "claude",
				prompt: "do the thing",
				model: "claude-opus-9",
			}),
		).toThrow(/Unsupported model "claude-opus-9" for Claude/);
	});

	it("accepts and launches the effort levels the agent reported for a model", () => {
		const db = createTestDb();
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000e",
				presetId: "agy",
				label: "Antigravity",
				command: "agy",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				resumeArgsJson: "[]",
				envJson: "{}",
				displayOrder: 4,
			})
			.run();
		const launch = (effort: string) =>
			buildTerminalAgentLaunch(db, {
				workspaceId: "11111111-1111-1111-1111-111111111111",
				agent: "agy",
				prompt: "p",
				model: "gpt-oss-120b",
				effort,
			});
		expect(() => launch("medium")).toThrow(/does not support a reasoning/);
		recordTerminalCatalog(db, "00000000-0000-0000-0000-00000000000e", {
			availability: "reported",
			models: [
				{
					id: "gpt-oss-120b",
					label: "GPT-OSS 120B",
					efforts: [{ id: "medium", label: "Medium" }],
				},
			],
		});
		expect(launch("medium").fullCommand).toContain(
			"--model gpt-oss-120b --effort medium",
		);
		expect(() => launch("high")).toThrow(/Unsupported reasoning effort "high"/);
	});

	it("throws NOT_FOUND for an unknown agent", () => {
		const db = createTestDb();
		expect(() =>
			buildTerminalAgentLaunch(db, {
				workspaceId: "11111111-1111-1111-1111-111111111111",
				agent: "nope",
				prompt: "p",
			}),
		).toThrow(/No host agent config matching 'nope'/);
	});
});

describe("buildTerminalAgentLaunch default account env", () => {
	// tmpdir always exists, which is all resolveDefaultAccountEnv checks.
	const existingDir = tmpdir();

	// setDefaultAccountSelection also publishes the host-wide pointer files
	// under SUPERSET_HOME_DIR, which agent launches read on every start. Give
	// each case its own home: without one these writes land in the real
	// ~/.superset and repoint the developer's Codex and Claude accounts at
	// $TMPDIR. scripts/test-preload.ts keeps that off the real home even if
	// this hook is lost; the per-test dir also keeps the cases independent.
	let previousSupersetHome: string | undefined;
	let supersetHome = "";

	beforeEach(() => {
		previousSupersetHome = process.env.SUPERSET_HOME_DIR;
		supersetHome = mkdtempSync(join(tmpdir(), "agents-default-account-"));
		process.env.SUPERSET_HOME_DIR = supersetHome;
	});

	afterEach(() => {
		if (previousSupersetHome === undefined)
			delete process.env.SUPERSET_HOME_DIR;
		else process.env.SUPERSET_HOME_DIR = previousSupersetHome;
		rmSync(supersetHome, { recursive: true, force: true });
	});

	function seedClaude(db: HostDb, env: Record<string, string> = {}) {
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000c",
				presetId: "claude",
				label: "Claude",
				command: "claude",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				envJson: JSON.stringify(env),
				displayOrder: 0,
			})
			.run();
	}

	it("injects CLAUDE_CONFIG_DIR for claude agents when a default account is set", () => {
		const db = createTestDb();
		seedClaude(db);
		setDefaultAccountSelection(db, "claude", existingDir);
		const launch = buildTerminalAgentLaunch(db, {
			workspaceId: "11111111-1111-1111-1111-111111111111",
			agent: "claude",
			prompt: "hi",
		});
		expect(launch.fullCommand).toBe(
			`CLAUDE_CONFIG_DIR='${existingDir}' SUPERSET_DEFAULT_CLAUDE_CONFIG_DIR='${existingDir}' SUPERSET_AGENT_DEFINITION_ID='00000000-0000-0000-0000-00000000000c' claude hi`,
		);
	});

	it("lets a per-agent CLAUDE_CONFIG_DIR beat the host default", () => {
		const db = createTestDb();
		seedClaude(db, { CLAUDE_CONFIG_DIR: "/pinned/profile" });
		setDefaultAccountSelection(db, "claude", existingDir);
		const launch = buildTerminalAgentLaunch(db, {
			workspaceId: "11111111-1111-1111-1111-111111111111",
			agent: "claude",
			prompt: "hi",
		});
		// The per-agent value wins for CLAUDE_CONFIG_DIR; the SUPERSET_DEFAULT_*
		// twin still carries the host default so the wrapper can re-resolve a
		// later account switch without overriding the user-pinned value.
		expect(launch.fullCommand).toBe(
			`CLAUDE_CONFIG_DIR='/pinned/profile' SUPERSET_DEFAULT_CLAUDE_CONFIG_DIR='${existingDir}' SUPERSET_AGENT_DEFINITION_ID='00000000-0000-0000-0000-00000000000c' claude hi`,
		);
	});

	it("skips injection when the selected profile dir no longer exists", () => {
		const db = createTestDb();
		seedClaude(db);
		setDefaultAccountSelection(db, "claude", "/no/such/profile-dir");
		const launch = buildTerminalAgentLaunch(db, {
			workspaceId: "11111111-1111-1111-1111-111111111111",
			agent: "claude",
			prompt: "hi",
		});
		expect(launch.fullCommand).toBe(
			"SUPERSET_AGENT_DEFINITION_ID='00000000-0000-0000-0000-00000000000c' claude hi",
		);
	});

	it("does not leak provider account env into other presets", () => {
		const db = createTestDb();
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000d",
				presetId: "amp",
				label: "Amp",
				command: "amp",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				envJson: "{}",
				displayOrder: 0,
			})
			.run();
		setDefaultAccountSelection(db, "claude", existingDir);
		setDefaultAccountSelection(db, "codex", existingDir);
		const launch = buildTerminalAgentLaunch(db, {
			workspaceId: "11111111-1111-1111-1111-111111111111",
			agent: "amp",
			prompt: "hi",
		});
		expect(launch.fullCommand).toBe(
			"SUPERSET_AGENT_DEFINITION_ID='00000000-0000-0000-0000-00000000000d' amp hi",
		);
	});

	it("clearing the default (null) restores the system login", () => {
		const db = createTestDb();
		seedClaude(db);
		setDefaultAccountSelection(db, "claude", existingDir);
		setDefaultAccountSelection(db, "claude", null);
		const launch = buildTerminalAgentLaunch(db, {
			workspaceId: "11111111-1111-1111-1111-111111111111",
			agent: "claude",
			prompt: "hi",
		});
		expect(launch.fullCommand).toBe(
			"SUPERSET_AGENT_DEFINITION_ID='00000000-0000-0000-0000-00000000000c' claude hi",
		);
	});
});

describe("validateAgentModelSelection", () => {
	it("leaves the model unset so the agent can use its own default", () => {
		expect(() =>
			validateAgentModelSelection("claude", "Claude", undefined),
		).not.toThrow();
	});

	it("accepts a pinned legacy model for the selected agent", () => {
		expect(() =>
			validateAgentModelSelection("claude", "Claude", "claude-opus-4-8"),
		).not.toThrow();
	});

	it("rejects an unknown model instead of silently dropping the flag", () => {
		try {
			validateAgentModelSelection("claude", "Claude", "claude-opus-9");
			throw new Error("Expected validation to fail");
		} catch (error) {
			expect(error).toBeInstanceOf(TRPCError);
			expect((error as TRPCError).code).toBe("BAD_REQUEST");
			expect((error as Error).message).toContain(
				'Unsupported model "claude-opus-9" for Claude. Choose one of: ',
			);
			expect((error as Error).message).toContain("claude-opus-4-8");
		}
	});

	it("rejects overrides for agents without model support", () => {
		try {
			validateAgentModelSelection("superset", "Paradev", "claude-opus-5");
			throw new Error("Expected validation to fail");
		} catch (error) {
			expect(error).toBeInstanceOf(TRPCError);
			expect((error as TRPCError).code).toBe("BAD_REQUEST");
			expect((error as Error).message).toBe(
				"Paradev does not support a model override. Omit model to use the agent default.",
			);
		}
	});
});

describe("validateAgentEffortSelection", () => {
	it("leaves the effort unset so the agent can use its own default", () => {
		expect(() =>
			validateAgentEffortSelection("codex", "Codex", undefined),
		).not.toThrow();
	});

	it("accepts a supported effort for the selected agent", () => {
		expect(() =>
			validateAgentEffortSelection("codex", "Codex", "xhigh"),
		).not.toThrow();
	});

	it("rejects an invalid effort with the supported values", () => {
		try {
			validateAgentEffortSelection("codex", "Codex", "extreme");
			throw new Error("Expected validation to fail");
		} catch (error) {
			expect(error).toBeInstanceOf(TRPCError);
			expect((error as TRPCError).code).toBe("BAD_REQUEST");
			expect((error as Error).message).toBe(
				'Unsupported reasoning effort "extreme" for Codex. Choose one of: low, medium, high, xhigh, max, ultra.',
			);
		}
	});

	it("rejects an effort the selected model does not accept", () => {
		expect(() =>
			validateAgentEffortSelection("codex", "Codex", "ultra", "gpt-5.6-sol"),
		).not.toThrow();
		try {
			validateAgentEffortSelection("codex", "Codex", "ultra", "gpt-6-luna");
			throw new Error("Expected validation to fail");
		} catch (error) {
			expect((error as Error).message).toBe(
				'Unsupported reasoning effort "ultra" for Codex with model gpt-6-luna. Choose one of: low, medium, high, xhigh, max.',
			);
		}
	});

	it("rejects overrides for agents without effort support", () => {
		try {
			validateAgentEffortSelection("superset", "Paradev", "high");
			throw new Error("Expected validation to fail");
		} catch (error) {
			expect(error).toBeInstanceOf(TRPCError);
			expect((error as TRPCError).code).toBe("BAD_REQUEST");
			expect((error as Error).message).toBe(
				"Paradev does not support a reasoning effort override. Omit effort to use the agent default.",
			);
		}
	});

	it("accepts a cursor-agent effort sibling passed as the model itself", () => {
		expect(() =>
			validateAgentModelSelection(
				"cursor-agent",
				"Cursor Agent",
				"claude-fable-5-thinking-xhigh",
			),
		).not.toThrow();
	});

	it("accepts cursor-agent efforts only on models with a ladder", () => {
		expect(() =>
			validateAgentEffortSelection(
				"cursor-agent",
				"Cursor Agent",
				"low",
				"claude-opus-4-8-high",
			),
		).not.toThrow();
		try {
			validateAgentEffortSelection(
				"cursor-agent",
				"Cursor Agent",
				"low",
				"auto",
			);
			throw new Error("Expected validation to fail");
		} catch (error) {
			expect((error as Error).message).toBe(
				"Cursor Agent does not support a reasoning effort override with model auto. Omit effort to use the agent default.",
			);
		}
		try {
			validateAgentEffortSelection("cursor-agent", "Cursor Agent", "low");
			throw new Error("Expected validation to fail");
		} catch (error) {
			expect((error as Error).message).toBe(
				"Cursor Agent does not support a reasoning effort override without a model. Omit effort to use the agent default.",
			);
		}
	});
});

describe("validateAgentModeSelection", () => {
	it("leaves the mode unset so the agent can use its own default", () => {
		expect(() =>
			validateAgentModeSelection("omp", "Oh My Pi", undefined),
		).not.toThrow();
	});

	it("accepts OMP plan mode", () => {
		expect(() =>
			validateAgentModeSelection("omp", "Oh My Pi", "plan"),
		).not.toThrow();
	});

	it("rejects unsupported launch modes", () => {
		expect(() =>
			validateAgentModeSelection("omp", "Oh My Pi", "review"),
		).toThrow('Unsupported launch mode "review" for Oh My Pi');
		expect(() => validateAgentModeSelection("pi", "Pi", "plan")).toThrow(
			"Pi does not support a launch mode override",
		);
		expect(() =>
			validateAgentModeSelection("claude", "Claude", "plan"),
		).toThrow("Claude does not support a launch mode override");
	});
});

describe("validateAgentLaunchOptions", () => {
	function seedClaude(db: HostDb) {
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000d",
				presetId: "claude",
				label: "Claude",
				command: "claude",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				envJson: "{}",
				displayOrder: 0,
			})
			.run();
	}

	it("accepts a chat permission mode for a chat launch", () => {
		const db = createTestDb();
		seedClaude(db);
		for (const mode of ["default", "acceptEdits", "auto", "plan"]) {
			expect(() =>
				validateAgentLaunchOptions(db, {
					agent: "claude",
					mode,
					surface: "chat",
				}),
			).not.toThrow();
		}
	});

	it("rejects a mode the chat does not offer", () => {
		const db = createTestDb();
		seedClaude(db);
		expect(() =>
			validateAgentLaunchOptions(db, {
				agent: "claude",
				mode: "review",
				surface: "chat",
			}),
		).toThrow('Unsupported launch mode "review" for Claude');
	});

	it("keeps rejecting a chat mode on a terminal launch", () => {
		const db = createTestDb();
		seedClaude(db);
		expect(() =>
			validateAgentLaunchOptions(db, { agent: "claude", mode: "auto" }),
		).toThrow("Claude does not support a launch mode override");
	});
});

describe("validateChatLaunchOptions", () => {
	function seedClaude(db: HostDb) {
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000e",
				presetId: "claude",
				label: "Claude",
				command: "claude",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				envJson: "{}",
				displayOrder: 0,
			})
			.run();
	}

	const catalog: AgentModelCatalog = {
		availability: "reported",
		models: [
			{ id: "opus", label: "Opus" },
			{ id: "sonnet", label: "Sonnet" },
		],
		defaultModel: { id: "opus", label: "Opus" },
		defaultEfforts: [
			{ id: "low", label: "Low" },
			{ id: "high", label: "High" },
		],
	};

	function check(
		launch: { model?: string; effort?: string; surface?: "chat" | "terminal" },
		reported: AgentModelCatalog = catalog,
	) {
		const db = createTestDb();
		seedClaude(db);
		const ctx = {
			db,
			runtime: { chat: () => ({ live: { supports: () => true } }) },
		} as unknown as Pick<HostServiceContext, "db" | "runtime">;
		return validateChatLaunchOptions(
			ctx,
			{ agent: "claude", surface: "chat", ...launch },
			{},
			async () => reported,
		);
	}

	it("rejects a model the chat does not offer", async () => {
		await expect(check({ model: "sonet" })).rejects.toThrow(
			'Unsupported model "sonet" for Claude. Choose one of: opus, sonnet.',
		);
	});

	it("rejects an effort the chat's default model does not offer", async () => {
		await expect(check({ effort: "ultra" })).rejects.toThrow(
			'Unsupported reasoning effort "ultra" for Claude. Choose one of: low, high.',
		);
	});

	it("accepts a model and an effort the chat offers", async () => {
		await expect(check({ model: "opus" })).resolves.toBeUndefined();
		await expect(check({ effort: "high" })).resolves.toBeUndefined();
	});

	it("treats the default alias as the chat's default model", async () => {
		await expect(
			check({ model: "default", effort: "high" }),
		).resolves.toBeUndefined();
		await expect(check({ model: "default", effort: "ultra" })).rejects.toThrow(
			'Unsupported reasoning effort "ultra" for Claude.',
		);
	});

	it("skips a terminal launch and a catalog the chat did not report", async () => {
		await expect(
			check({ model: "sonet", surface: "terminal" }),
		).resolves.toBeUndefined();
		await expect(
			check({ model: "sonet" }, { ...catalog, availability: "unknown" }),
		).resolves.toBeUndefined();
	});
});

describe("bindResumedSession", () => {
	function seedCodexConfig(db: HostDb) {
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000c",
				presetId: "codex",
				label: "Codex",
				command: "codex",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: JSON.stringify(["--"]),
				resumeArgsJson: JSON.stringify(["resume"]),
				forkArgsJson: JSON.stringify(["fork", "{sessionId}"]),
				envJson: "{}",
				displayOrder: 0,
			})
			.run();
	}

	const WORKSPACE_ID = "11111111-1111-1111-1111-111111111111";
	const TERMINAL_ID = "22222222-2222-2222-2222-222222222222";

	it("binds the resumed session id without waiting for a hook", () => {
		const db = createTestDb();
		seedCodexConfig(db);
		const store = new TerminalAgentStore();

		bindResumedSession(
			{ db, terminalAgentStore: store },
			{
				workspaceId: WORKSPACE_ID,
				agent: "codex",
				prompt: "",
				resumeSessionId: "01a058a7-3990-7921-bb87-66c7370b999e",
			},
			TERMINAL_ID,
		);

		expect(store.list()).toMatchObject([
			{
				terminalId: TERMINAL_ID,
				agentId: "codex",
				agentSessionId: "01a058a7-3990-7921-bb87-66c7370b999e",
				definitionId: "00000000-0000-0000-0000-00000000000c",
				lastEventType: "Attached",
			},
		]);
	});

	it("leaves a fresh (non-resumed) launch unbound", () => {
		const db = createTestDb();
		seedCodexConfig(db);
		const store = new TerminalAgentStore();

		bindResumedSession(
			{ db, terminalAgentStore: store },
			{ workspaceId: WORKSPACE_ID, agent: "codex", prompt: "go" },
			TERMINAL_ID,
		);

		expect(store.list()).toEqual([]);
	});

	it("keeps the bound id when the wrapper's launch report arrives without one", () => {
		const db = createTestDb();
		seedCodexConfig(db);
		const store = new TerminalAgentStore();

		bindResumedSession(
			{ db, terminalAgentStore: store },
			{
				workspaceId: WORKSPACE_ID,
				agent: "codex",
				prompt: "",
				resumeSessionId: "01a058a7-3990-7921-bb87-66c7370b999e",
			},
			TERMINAL_ID,
		);
		store.recordEvent({
			terminalId: TERMINAL_ID,
			workspaceId: WORKSPACE_ID,
			eventType: "Attached",
			agentId: "codex",
			occurredAt: Date.now(),
		});

		expect(store.list()[0]?.agentSessionId).toBe(
			"01a058a7-3990-7921-bb87-66c7370b999e",
		);
	});
});

describe("custom agent resume", () => {
	const WORKSPACE_ID = "11111111-1111-1111-1111-111111111111";
	const TERMINAL_ID = "22222222-2222-2222-2222-222222222222";
	const CUSTOM_ID = "00000000-0000-0000-0000-0000000000aa";

	function seedClaudeAndWrapper(db: HostDb) {
		for (const [id, presetId, command, displayOrder] of [
			["00000000-0000-0000-0000-000000000001", "claude", "claude", 0],
			[CUSTOM_ID, "custom", "/Users/me/bin/claude-pool.sh", 1],
		] as const) {
			db.insert(schema.hostAgentConfigs)
				.values({
					id,
					presetId,
					label: id === CUSTOM_ID ? "Claude Pool" : "Claude",
					command,
					argsJson: "[]",
					promptTransport: "argv",
					promptArgsJson: "[]",
					resumeArgsJson: JSON.stringify(["--resume"]),
					forkArgsJson: "[]",
					envJson: "{}",
					displayOrder,
				})
				.run();
		}
	}

	it("stamps the launching config on the agent's environment", () => {
		const db = createTestDb();
		seedClaudeAndWrapper(db);

		const { fullCommand } = buildTerminalAgentLaunch(db, {
			workspaceId: WORKSPACE_ID,
			agent: CUSTOM_ID,
			prompt: "",
		});

		expect(fullCommand).toContain(
			`SUPERSET_AGENT_DEFINITION_ID='${CUSTOM_ID}'`,
		);
	});

	it.each([
		["an argv command", "printenv", ["SUPERSET_AGENT_DEFINITION_ID"]],
		["a shell-code command", "printenv SUPERSET_AGENT_DEFINITION_ID | cat", []],
	])("hands the config id to the agent process for %s", (_, command, args) => {
		const db = createTestDb();
		db.insert(schema.hostAgentConfigs)
			.values({
				id: CUSTOM_ID,
				presetId: "custom",
				label: "Probe",
				command,
				argsJson: JSON.stringify(args),
				promptTransport: "argv",
				promptArgsJson: "[]",
				envJson: "{}",
				displayOrder: 0,
			})
			.run();

		const { fullCommand } = buildTerminalAgentLaunch(db, {
			workspaceId: WORKSPACE_ID,
			agent: CUSTOM_ID,
			prompt: "",
		});
		const run = Bun.spawnSync(["sh", "-c", fullCommand], {
			env: { PATH: process.env.PATH ?? "" },
		});

		expect(run.stdout.toString().trim()).toBe(CUSTOM_ID);
	});

	it("resumes the session with the config its hook reported", async () => {
		const db = createTestDb();
		seedClaudeAndWrapper(db);
		db.insert(schema.terminalSessions)
			.values({ id: TERMINAL_ID, originWorkspaceId: null })
			.run();
		const store = new TerminalAgentStore(
			new SqliteTerminalAgentBindingPersistence(db),
		);
		store.recordEvent({
			terminalId: TERMINAL_ID,
			workspaceId: WORKSPACE_ID,
			eventType: "Stop",
			agentId: "claude",
			agentSessionId: "sess-1",
			definitionId: CUSTOM_ID as HostAgentConfigId,
			occurredAt: Date.now(),
		});
		store.markTerminalExited(TERMINAL_ID);

		const runCalls: AgentRunInput[] = [];
		await resumeTerminalAgentSession(
			{
				db,
				terminalAgentStore: store,
				runAgent: async (input) => {
					runCalls.push(input);
					return { kind: "terminal", sessionId: "t-new", label: "" };
				},
				disposeSession: async () => ({ daemonCloseSucceeded: true }),
				hasSession: () => null,
				eventBus: { broadcastTerminalLifecycle: () => {} },
			},
			{ workspaceId: WORKSPACE_ID, terminalId: TERMINAL_ID },
		);

		expect(runCalls).toMatchObject([
			{ agent: CUSTOM_ID, resumeSessionId: "sess-1", resumeAgentId: "claude" },
		]);
	});

	it("binds a resumed custom session at launch under the harness that reported it", () => {
		const db = createTestDb();
		seedClaudeAndWrapper(db);
		const store = new TerminalAgentStore();

		bindResumedSession(
			{ db, terminalAgentStore: store },
			{
				workspaceId: WORKSPACE_ID,
				agent: CUSTOM_ID,
				prompt: "",
				resumeSessionId: "sess-1",
				resumeAgentId: "claude",
			},
			TERMINAL_ID,
		);

		expect(store.list()).toMatchObject([
			{
				terminalId: TERMINAL_ID,
				agentId: "claude",
				agentSessionId: "sess-1",
				definitionId: CUSTOM_ID,
			},
		]);
	});
});

describe("continuationTarget", () => {
	const workspaceId = "11111111-1111-1111-1111-111111111111";
	const terminalId = "22222222-2222-2222-2222-222222222222";

	function seedClaude(db: HostDb) {
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000a",
				presetId: "claude",
				label: "Claude",
				command: "claude",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				resumeArgsJson: "[]",
				forkArgsJson: "[]",
				envJson: "{}",
				displayOrder: 0,
			})
			.run();
	}

	// Seeded too, so a codex binding names a REAL config that differs from
	// claude rather than an agent the host does not have.
	function seedCodex(db: HostDb) {
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000b",
				presetId: "codex",
				label: "Codex",
				command: "codex",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				resumeArgsJson: "[]",
				forkArgsJson: "[]",
				envJson: "{}",
				displayOrder: 1,
			})
			.run();
	}

	// A second row of one preset. A client persists an instance id as an
	// automation's agent in exactly this case, since the preset slug no longer
	// names a single config.
	function seedSecondClaude(db: HostDb) {
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000c",
				presetId: "claude",
				label: "Claude (work)",
				command: "claude",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				resumeArgsJson: "[]",
				forkArgsJson: "[]",
				envJson: "{}",
				displayOrder: 2,
			})
			.run();
	}

	function seedCustomAgent(db: HostDb, id: string, command: string) {
		db.insert(schema.hostAgentConfigs)
			.values({
				id,
				presetId: "custom",
				label: "Team Claude",
				command,
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				resumeArgsJson: "[]",
				forkArgsJson: "[]",
				envJson: "{}",
				displayOrder: 3,
			})
			.run();
	}

	function boundStore(agentId: "claude" | "codex" = "claude") {
		const store = new TerminalAgentStore();
		store.recordEvent({
			terminalId,
			workspaceId,
			eventType: "Attached",
			agentId,
			occurredAt: Date.now(),
		});
		return store;
	}

	const run = {
		workspaceId,
		agent: "claude",
		prompt: "go",
		continueTerminalId: terminalId,
	};

	it("accepts the live session the caller named", () => {
		const db = createTestDb();
		seedClaude(db);
		expect(continuationTarget(db, boundStore(), run)).toEqual({
			terminalId,
			label: "Claude",
		});
	});

	it("continues a terminal agent without opening the chat runtime", async () => {
		const db = createTestDb();
		seedClaude(db);
		let chatOpened = false;
		const continued = await continueAgent(
			{
				db,
				eventBus: {} as HostServiceContext["eventBus"],
				terminalAgentStore: boundStore(),
				runtime: {
					chat: () => {
						chatOpened = true;
						throw new Error("chat runtime opened");
					},
				} as unknown as HostServiceContext["runtime"],
			},
			run,
		);
		expect({ continued, chatOpened }).toEqual({
			continued: null,
			chatOpened: false,
		});
	});

	it("declines when the caller named no terminal", () => {
		const db = createTestDb();
		seedClaude(db);
		expect(
			continuationTarget(db, boundStore(), {
				...run,
				continueTerminalId: undefined,
			}),
		).toBeNull();
	});

	it("declines an empty prompt, which only a launch can honour", () => {
		const db = createTestDb();
		seedClaude(db);
		expect(
			continuationTarget(db, boundStore(), { ...run, prompt: "   " }),
		).toBeNull();
	});

	// A running process cannot adopt a different model/effort/mode, so these
	// have to launch rather than be silently dropped.
	for (const option of ["model", "effort", "mode"] as const) {
		it(`declines when ${option} is set, since it only applies at launch`, () => {
			const db = createTestDb();
			seedClaude(db);
			expect(
				continuationTarget(db, boundStore(), { ...run, [option]: "x" }),
			).toBeNull();
		});
	}

	it("declines a terminal with no live agent binding", () => {
		const db = createTestDb();
		seedClaude(db);
		expect(continuationTarget(db, new TerminalAgentStore(), run)).toBeNull();
	});

	// The guard that stops a prompt landing in whatever agent happens to hold
	// the terminal now.
	it("declines when a different agent is bound to that terminal", () => {
		const db = createTestDb();
		seedClaude(db);
		seedCodex(db);
		expect(continuationTarget(db, boundStore("codex"), run)).toBeNull();
	});

	it("declines a binding that belongs to another workspace", () => {
		const db = createTestDb();
		seedClaude(db);
		expect(
			continuationTarget(db, boundStore(), {
				...run,
				workspaceId: "33333333-3333-3333-3333-333333333333",
			}),
		).toBeNull();
	});
	it("continues a chat bound to the terminal while its session is alive", () => {
		const db = createTestDb();
		seedClaude(db);
		const store = new TerminalAgentStore();
		store.recordChatEvent({
			terminalId,
			workspaceId,
			eventType: "Stop",
			agentId: "claude",
			chatSessionId: "chat-1",
			occurredAt: Date.now(),
		});
		const live = (status: string) => ({ get: () => ({ state: { status } }) });

		expect(chatContinuationTarget(db, store, live("idle"), run)).toEqual({
			terminalId,
			chatSessionId: "chat-1",
			label: "Claude",
		});
		expect(chatContinuationTarget(db, store, live("dead"), run)).toBeNull();
	});

	it("launches a chat only when asked for one with an ACP harness", () => {
		const db = createTestDb();
		seedClaude(db);
		const launch = { workspaceId, agent: "claude", prompt: "go" };
		const claudeChat = {
			harness: "claude-acp",
			label: "Claude",
			agentConfigId: "00000000-0000-0000-0000-00000000000a",
			attachments: [],
		};

		expect(
			chatLaunchTarget(db, { ...launch, surface: "chat", mode: "plan" }),
		).toEqual(claudeChat);
		expect(
			chatLaunchTarget(db, { ...launch, surface: "chat", effort: "high" }),
		).toEqual(claudeChat);
		expect(chatLaunchTarget(db, launch)).toBeNull();
	});

	it("chats as a custom agent that runs the claude or codex CLI", () => {
		const db = createTestDb();
		const seedCustom = (id: string, label: string, command: string) =>
			db
				.insert(schema.hostAgentConfigs)
				.values({
					id,
					presetId: "custom",
					label,
					command,
					argsJson: '["--permission-mode","auto"]',
					promptTransport: "argv",
					promptArgsJson: "[]",
					envJson: JSON.stringify({ CLAUDE_CONFIG_DIR: "/tmp/personal" }),
					displayOrder: 1,
				})
				.run();
		seedCustom("00000000-0000-0000-0000-0000000000c1", "Personal", "claude");
		seedCustom("00000000-0000-0000-0000-0000000000c2", "Codex", "/bin/codex");
		seedCustom("00000000-0000-0000-0000-0000000000c3", "Other", "aider");
		const chat = (agent: string) =>
			chatLaunchTarget(db, { workspaceId, agent, prompt: "", surface: "chat" });

		expect(chat("00000000-0000-0000-0000-0000000000c1")).toEqual({
			harness: "claude-acp",
			label: "Personal",
			agentConfigId: "00000000-0000-0000-0000-0000000000c1",
			attachments: [],
		});
		expect(chat("00000000-0000-0000-0000-0000000000c2")).toEqual({
			harness: "codex-acp",
			label: "Codex",
			agentConfigId: "00000000-0000-0000-0000-0000000000c2",
			attachments: [],
		});
		expect(chat("00000000-0000-0000-0000-0000000000c3")).toBeNull();
	});

	// A hook-recorded binding carries only the binary's builtin id, while a
	// client persists an instance id as the agent when a preset is not unique
	// on the host. Comparing instances made those two never match, so a pinned
	// automation started another session on every run (#7941).
	it("accepts a second instance of the preset the terminal runs", () => {
		const db = createTestDb();
		seedClaude(db);
		seedSecondClaude(db);
		expect(
			continuationTarget(db, boundStore(), {
				...run,
				agent: "00000000-0000-0000-0000-00000000000c",
			}),
		).toEqual({ terminalId, label: "Claude (work)" });
	});

	it("accepts a custom agent that runs the same binary", () => {
		const db = createTestDb();
		seedClaude(db);
		seedCustomAgent(db, "custom:team", "/usr/local/bin/claude");
		expect(
			continuationTarget(db, boundStore(), { ...run, agent: "custom:team" }),
		).toEqual({ terminalId, label: "Team Claude" });
	});

	it("declines a custom agent that runs another binary", () => {
		const db = createTestDb();
		seedClaude(db);
		seedCustomAgent(db, "custom:omp", "omp --model x");
		expect(
			continuationTarget(db, boundStore(), { ...run, agent: "custom:omp" }),
		).toBeNull();
	});

	it("accepts a custom agent that runs the binary when no preset row of it is left", () => {
		const db = createTestDb();
		seedCustomAgent(db, "custom:team", "claude");
		expect(
			continuationTarget(db, boundStore(), { ...run, agent: "custom:team" }),
		).toEqual({ terminalId, label: "Team Claude" });
	});
});

describe("attachments handed to an agent launch", () => {
	const workspaceId = "11111111-1111-1111-1111-111111111111";
	let manifestDir: string;

	beforeEach(() => {
		manifestDir = mkdtempSync(join(tmpdir(), "superset-agent-attachments-"));
		process.env.HOST_MANIFEST_DIR = manifestDir;
	});

	afterEach(() => {
		rmSync(manifestDir, { recursive: true, force: true });
		delete process.env.HOST_MANIFEST_DIR;
	});

	function seedClaude(db: HostDb) {
		db.insert(schema.hostAgentConfigs)
			.values({
				id: "00000000-0000-0000-0000-00000000000a",
				presetId: "claude",
				label: "Claude",
				command: "claude",
				argsJson: "[]",
				promptTransport: "argv",
				promptArgsJson: "[]",
				resumeArgsJson: "[]",
				forkArgsJson: "[]",
				envJson: "{}",
				displayOrder: 0,
			})
			.run();
	}

	it("a cloud launch's first-prompt part carries the fileId it was imported from", async () => {
		const server = Bun.serve({
			port: 0,
			fetch: () => new Response("png"),
		});
		try {
			const fileId = crypto.randomUUID();
			const [imported] = await importCloudAttachments(
				{
					api: {
						attachment: {
							resolve: {
								mutate: async () => [
									{
										fileId,
										name: "shot.png",
										contentType: "image/png",
										sizeBytes: 3,
										url: server.url.href,
									},
								],
							},
						},
					},
				},
				[fileId],
			);
			const db = createTestDb();
			seedClaude(db);

			const target = chatLaunchTarget(db, {
				workspaceId,
				agent: "claude",
				prompt: "look",
				surface: "chat",
				attachmentIds: [imported?.attachmentId ?? ""],
			});
			expect(target?.attachments).toEqual([
				{
					attachmentId: imported?.attachmentId ?? "",
					fileId,
					name: "shot.png",
					mimeType: "image/png",
					sizeBytes: 3,
				},
			]);
		} finally {
			server.stop(true);
		}
	});

	it("a terminal launch stamps the attachments it lists as used", () => {
		const metadata: AttachmentMetadata = {
			attachmentId: crypto.randomUUID(),
			mediaType: "image/png",
			sizeBytes: 1,
			createdAt: 0,
			lastUsedAt: 0,
		};
		writeAttachment(new Uint8Array([1]), metadata);
		const db = createTestDb();
		seedClaude(db);

		buildTerminalAgentLaunch(db, {
			workspaceId,
			agent: "claude",
			prompt: "look",
			attachmentIds: [metadata.attachmentId],
		});
		expect(
			readAttachmentMetadata(metadata.attachmentId)?.lastUsedAt,
		).toBeGreaterThan(0);
	});
});
