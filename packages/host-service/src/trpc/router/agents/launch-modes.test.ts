import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { resolve } from "node:path";
import {
	type ChatRuntime,
	FakeHarness,
	SelectionMemory,
} from "@superset/chat-runtime";
import { createTestRuntime, waitFor } from "@superset/chat-runtime/testing";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../../../db";
import * as schema from "../../../db/schema";
import { TerminalAgentStore } from "../../../terminal-agents";
import type { HostServiceContext } from "../../../types";
import { sessionsRouter } from "../sessions/sessions";
import { agentsRouter, validateAgentLaunchOptions } from "./agents";

const WORKSPACE = "11111111-1111-4111-8111-111111111111";
const OTHER_WORKSPACE = "22222222-2222-4222-8222-222222222222";
const REPORTED_MODES = [
	{ id: "default", label: "Ask", description: "Asks before each command" },
	{ id: "bypassPermissions", label: "Full access" },
];

let db: HostDb;
let runtime: ChatRuntime;
let refuseMode: boolean;
let agents: ReturnType<typeof agentsRouter.createCaller>;
let sessions: ReturnType<typeof sessionsRouter.createCaller>;

class ModeHarness extends FakeHarness {
	override setMode(modeId: string): Promise<boolean> {
		return refuseMode ? Promise.resolve(false) : super.setMode(modeId);
	}
}

beforeEach(() => {
	refuseMode = false;
	db = drizzle(new Database(":memory:"), { schema }) as unknown as HostDb;
	migrate(db as never, {
		migrationsFolder: resolve(import.meta.dir, "../../../../drizzle"),
	});
	db.insert(schema.projects).values({ id: "project", repoPath: "/repo" }).run();
	for (const id of [WORKSPACE, OTHER_WORKSPACE])
		db.insert(schema.workspaces)
			.values({
				id,
				projectId: "project",
				worktreePath: "/repo",
				branch: "main",
				name: "fixture",
			})
			.run();
	for (const [displayOrder, [id, presetId, command]] of [
		["claude-config", "claude", "claude"],
		["work-config", "custom", "/opt/bin/claude"],
		["omp-config", "omp", "omp"],
	].entries())
		db.insert(schema.hostAgentConfigs)
			.values({
				id: id as string,
				presetId: presetId as string,
				command: command as string,
				promptTransport: "argv",
				label: id as string,
				displayOrder,
			})
			.run();
	runtime = createTestRuntime({
		harnesses: new Map([
			[
				"claude-acp",
				() =>
					new ModeHarness({
						start: [
							{
								kind: "session",
								session: {
									status: "idle",
									modeId: "default",
									availableModes: REPORTED_MODES,
								},
							},
						],
						turns: [],
					}),
			],
		]),
	});
	const ctx = {
		db,
		runtime: { chat: () => runtime },
		terminalAgentStore: new TerminalAgentStore(),
		isAuthenticated: true,
	} as unknown as HostServiceContext;
	agents = agentsRouter.createCaller(ctx);
	sessions = sessionsRouter.createCaller(ctx);
});

afterEach(async () => {
	await runtime.dispose();
});

async function startChat() {
	const { sessionId } = await sessions.create({
		workspaceId: WORKSPACE,
		agent: "claude",
	});
	await waitFor(() => runtime.live.get(sessionId)?.state.status === "idle");
	return { workspaceId: WORKSPACE, sessionId };
}

test("lists each agent's chat modes, and its terminal modes where no chat runs", async () => {
	const listed = await agents.modes({});
	expect(
		listed.map(({ agentId, surface, defaultModeId, modes }) => ({
			agentId,
			surface,
			defaultModeId,
			modes: modes.map((mode) => mode.id),
		})),
	).toEqual([
		{
			agentId: "claude-config",
			surface: "chat",
			defaultModeId: "bypassPermissions",
			modes: ["default", "acceptEdits", "auto", "plan", "bypassPermissions"],
		},
		{
			agentId: "work-config",
			surface: "chat",
			defaultModeId: "bypassPermissions",
			modes: ["default", "acceptEdits", "auto", "plan", "bypassPermissions"],
		},
		{
			agentId: "omp-config",
			surface: "terminal",
			defaultModeId: null,
			modes: ["plan"],
		},
	]);
});

test("a terminal launch of a chat agent offers no modes", async () => {
	expect(
		await agents.modes({ agent: "claude", surface: "terminal" }),
	).toMatchObject([{ surface: "terminal", modes: [], defaultModeId: null }]);
});

test("a custom agent that runs a chat CLI launches in that CLI's modes", () => {
	expect(() =>
		validateAgentLaunchOptions(db, {
			agent: "work-config",
			mode: "default",
			surface: "chat",
		}),
	).not.toThrow();
});

test("reads a live chat's mode and the modes its agent reported", async () => {
	const chat = await startChat();
	expect(await agents.sessionModes(chat)).toEqual({
		sessionId: chat.sessionId,
		modeId: "default",
		modes: REPORTED_MODES,
	});
	await expect(
		agents.sessionModes({ ...chat, workspaceId: OTHER_WORKSPACE }),
	).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("list and get show a live chat's mode, and none for a stopped chat", async () => {
	const chat = await startChat();
	expect(await sessions.list({ workspaceId: WORKSPACE })).toMatchObject([
		{ sessionId: chat.sessionId, modeId: "default" },
	]);
	expect((await sessions.get(chat)).modeId).toBe("default");
	await sessions.close(chat);
	expect((await sessions.get(chat)).modeId).toBeNull();
});

test("changes a live chat's mode without saving it for the user's next chats", async () => {
	const chat = await startChat();
	await sessions.setMode({ ...chat, mode: "bypassPermissions" });
	await waitFor(
		() =>
			runtime.live.get(chat.sessionId)?.state.modeId === "bypassPermissions",
	);
	expect(await agents.sessionModes(chat)).toMatchObject({
		modeId: "bypassPermissions",
	});
	expect(new SelectionMemory(runtime.db).get("claude-acp")).toEqual({});
});

test("refuses a mode the chat does not offer, one the agent rejects, and a stopped chat", async () => {
	const chat = await startChat();
	await expect(sessions.setMode({ ...chat, mode: "yolo" })).rejects.toThrow(
		"Choose one of: default, bypassPermissions",
	);
	refuseMode = true;
	await expect(
		sessions.setMode({ ...chat, mode: "bypassPermissions" }),
	).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
	await sessions.close(chat);
	await expect(
		sessions.setMode({ ...chat, mode: "bypassPermissions" }),
	).rejects.toMatchObject({ code: "CONFLICT" });
});
