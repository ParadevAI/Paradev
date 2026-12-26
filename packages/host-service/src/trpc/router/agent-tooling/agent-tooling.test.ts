import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import * as schema from "../../../db/schema";
import {
	initTerminalBaseEnv,
	resetTerminalBaseEnvForTests,
} from "../../../terminal/env";
import type { HostServiceContext } from "../../../types";
import { agentToolingRouter } from "./agent-tooling";
import { clearSlashCommandDiscoveryCache } from "./discovery";
import { clearMcpServerCache } from "./mcp-servers";

const MIGRATIONS_FOLDER = resolve(import.meta.dir, "../../../../drizzle");
const WORKSPACE_ID = "2b1e8c7e-1234-4abc-8def-0123456789ab";
const CONFIG_ID = "3c2f9d8f-5678-4abc-8def-0123456789ab";

let root: string;
let worktree: string;
let db: ReturnType<typeof drizzle<typeof schema>>;
let previousSupersetHomeDir: string | undefined;

type ChatRow = {
	scopeId: string;
	agentConfigId: string | null;
	live?: {
		mcpServersToSignIn: () => Promise<string[]>;
		signInMcpServer?: (server: string) => Promise<string | null>;
	};
};

function createCaller(chats: Record<string, ChatRow> = {}) {
	const runtime = {
		chat: () => ({
			sessions: { get: (id: string) => chats[id] ?? null },
			live: { get: (id: string) => chats[id]?.live ?? null },
		}),
	};
	const ctx = {
		db,
		isAuthenticated: true,
		runtime,
	} as unknown as HostServiceContext;
	return agentToolingRouter.createCaller(ctx);
}

function seedWorkspace(): void {
	db.insert(schema.workspaces)
		.values({
			id: WORKSPACE_ID,
			worktreePath: worktree,
			branch: "main",
			name: "test",
		})
		.run();
}

function seedAgentConfig(env: Record<string, string>): void {
	db.insert(schema.hostAgentConfigs)
		.values({
			id: CONFIG_ID,
			presetId: "claude",
			label: "Claude (work)",
			command: "claude",
			promptTransport: "argv",
			envJson: JSON.stringify(env),
			displayOrder: 0,
		})
		.run();
}

function writeCommand(configDir: string, name: string): void {
	mkdirSync(join(configDir, "commands"), { recursive: true });
	writeFileSync(
		join(configDir, "commands", `${name}.md`),
		`---\ndescription: ${name}\n---\n`,
	);
}

beforeEach(() => {
	previousSupersetHomeDir = process.env.SUPERSET_HOME_DIR;
	root = mkdtempSync(join(tmpdir(), "agent-tooling-router-test-"));
	process.env.SUPERSET_HOME_DIR = root;
	worktree = join(root, "worktree");
	mkdirSync(worktree, { recursive: true });
	const sqlite = new Database(":memory:");
	db = drizzle(sqlite, { schema });
	migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
	clearSlashCommandDiscoveryCache();
});

afterEach(() => {
	if (previousSupersetHomeDir === undefined) {
		delete process.env.SUPERSET_HOME_DIR;
	} else {
		process.env.SUPERSET_HOME_DIR = previousSupersetHomeDir;
	}
	rmSync(root, { recursive: true, force: true });
	clearSlashCommandDiscoveryCache();
});

describe("agentTooling.listSlashCommands", () => {
	it("rejects an unknown workspace with NOT_FOUND", async () => {
		expect(
			createCaller().listSlashCommands({
				workspaceId: WORKSPACE_ID,
				agent: "claude",
			}),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	it("returns empty for an agent without discovery support", async () => {
		seedWorkspace();
		expect(
			await createCaller().listSlashCommands({
				workspaceId: WORKSPACE_ID,
				agent: "gemini",
			}),
		).toEqual([]);
	});

	it("reads the config dir from the agent config's env", async () => {
		seedWorkspace();
		const configDir = join(root, "work-account");
		writeCommand(configDir, "from-config-env");
		seedAgentConfig({ CLAUDE_CONFIG_DIR: configDir });

		const result = await createCaller().listSlashCommands({
			workspaceId: WORKSPACE_ID,
			agent: "claude",
		});
		expect(
			result.filter((c) => c.kind === "custom").map((c) => c.name),
		).toEqual(["from-config-env"]);
	});

	it("resolves a custom-config UUID through its presetId", async () => {
		seedWorkspace();
		const configDir = join(root, "uuid-account");
		writeCommand(configDir, "via-uuid");
		seedAgentConfig({ CLAUDE_CONFIG_DIR: configDir });

		const result = await createCaller().listSlashCommands({
			workspaceId: WORKSPACE_ID,
			agent: CONFIG_ID,
		});
		expect(
			result.filter((c) => c.kind === "custom").map((c) => c.name),
		).toEqual(["via-uuid"]);
	});

	it("falls back to the host default account, and config env wins over it", async () => {
		seedWorkspace();
		const accountDir = join(root, "default-account");
		const configDir = join(root, "pinned-account");
		writeCommand(accountDir, "from-default-account");
		writeCommand(configDir, "from-config-env");
		db.insert(schema.hostSettings)
			.values({ id: 1, defaultClaudeConfigDir: accountDir })
			.run();

		const fromAccount = await createCaller().listSlashCommands({
			workspaceId: WORKSPACE_ID,
			agent: "claude",
		});
		expect(
			fromAccount.filter((c) => c.kind === "custom").map((c) => c.name),
		).toEqual(["from-default-account"]);

		seedAgentConfig({ CLAUDE_CONFIG_DIR: configDir });
		clearSlashCommandDiscoveryCache();
		const fromConfig = await createCaller().listSlashCommands({
			workspaceId: WORKSPACE_ID,
			agent: "claude",
		});
		expect(
			fromConfig.filter((c) => c.kind === "custom").map((c) => c.name),
		).toEqual(["from-config-env"]);
	});
});

describe("agentTooling.listMcpServers", () => {
	let configDir: string;

	beforeEach(() => {
		initTerminalBaseEnv({ PATH: "/usr/bin" });
		clearMcpServerCache();
		seedWorkspace();
		configDir = join(root, "work-account");
		mkdirSync(configDir, { recursive: true });
		writeFileSync(
			join(configDir, ".claude.json"),
			JSON.stringify({ mcpServers: { "work-only": { command: "node" } } }),
		);
		seedAgentConfig({ CLAUDE_CONFIG_DIR: configDir });
	});

	afterEach(() => {
		resetTerminalBaseEnvForTests();
		clearMcpServerCache();
	});

	async function serverNames(
		input: { agent: string; sessionId?: string },
		chats?: Record<string, ChatRow>,
	) {
		const { servers } = await createCaller(chats).listMcpServers({
			workspaceId: WORKSPACE_ID,
			...input,
		});
		return servers.map((server) => server.name);
	}

	it("reads the config dir of the agent config the chat launched with", async () => {
		const names = await serverNames(
			{ agent: "claude", sessionId: "chat-1" },
			{ "chat-1": { scopeId: WORKSPACE_ID, agentConfigId: CONFIG_ID } },
		);
		expect(names).toContain("work-only");
	});

	it("keeps the default account for a bare preset, and reads a config named by id", async () => {
		expect(await serverNames({ agent: "claude" })).not.toContain("work-only");
		expect(await serverNames({ agent: CONFIG_ID })).toContain("work-only");
	});

	it("marks the servers the running chat has to sign in to", async () => {
		const workOnly = async (mcpServersToSignIn: () => Promise<string[]>) => {
			const { servers } = await createCaller({
				"chat-1": {
					scopeId: WORKSPACE_ID,
					agentConfigId: CONFIG_ID,
					live: { mcpServersToSignIn },
				},
			}).listMcpServers({
				workspaceId: WORKSPACE_ID,
				agent: "claude",
				sessionId: "chat-1",
			});
			return servers.find((server) => server.name === "work-only");
		};

		expect(await workOnly(async () => ["work-only"])).toMatchObject({
			state: "available",
			needsSignIn: true,
		});
		const unanswered = await workOnly(() =>
			Promise.reject(new Error("Method not found")),
		);
		expect(unanswered?.state).toBe("available");
		expect(unanswered?.needsSignIn).toBeUndefined();
	});

	it("starts a sign-in only in a chat of the workspace", async () => {
		const chat = (scopeId: string) => ({
			scopeId,
			agentConfigId: CONFIG_ID,
			live: {
				mcpServersToSignIn: async () => [],
				signInMcpServer: async (server: string) =>
					`https://auth.example/${server}`,
			},
		});
		const caller = createCaller({
			"chat-1": chat(WORKSPACE_ID),
			"chat-2": chat("other-workspace"),
		});
		const signIn = (sessionId: string) =>
			caller.signInMcpServer({
				workspaceId: WORKSPACE_ID,
				sessionId,
				server: "work-only",
			});

		expect(await signIn("chat-1")).toEqual({
			url: "https://auth.example/work-only",
		});
		await expect(signIn("chat-2")).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	it("ignores a chat from another workspace", async () => {
		const names = await serverNames(
			{ agent: "claude", sessionId: "chat-1" },
			{ "chat-1": { scopeId: "other-workspace", agentConfigId: CONFIG_ID } },
		);
		expect(names).not.toContain("work-only");
	});
});
