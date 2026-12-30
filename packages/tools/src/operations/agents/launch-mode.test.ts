import { beforeEach, expect, test } from "bun:test";
import type { ToolContext } from "../../context";
import { createApiClient, createHostClient } from "../../links";
import { sessionsSetMode } from "../sessions/set-mode";
import { workspacesCreate } from "../workspaces/create";
import { agentsCreate } from "./create";
import { agentsList } from "./list";

const WORKSPACE_ID = "00000000-0000-4000-8000-000000000001";
const CONFIG = { id: "config-1", presetId: "claude", label: "Claude" };
const CHAT_MODES = {
	agentId: "config-1",
	presetId: "claude",
	label: "Claude",
	surface: "chat",
	modes: [
		{ id: "default", label: "Ask for approval" },
		{ id: "bypassPermissions", label: "Full access" },
	],
	defaultModeId: "bypassPermissions",
};
const TERMINAL_MODES = {
	...CHAT_MODES,
	surface: "terminal",
	modes: [],
	defaultModeId: null,
};

let calls: Record<string, unknown>;
let chatSetting: boolean;
let old: boolean;

const modeProcedures = new Set([
	"agents.modes",
	"agents.sessionModes",
	"sessions.setMode",
	"cloudWorkspace.agentModes",
]);

const answers: Record<string, (input: never) => unknown> = {
	"agents.modes": ({ surface }: { surface: string }) => [
		surface === "chat" ? CHAT_MODES : TERMINAL_MODES,
	],
	"agents.sessionModes": () => ({
		sessionId: "chat-1",
		modeId: "bypassPermissions",
		modes: CHAT_MODES.modes,
	}),
	"agents.run": () => ({
		kind: "terminal",
		sessionId: "terminal-1",
		chatSessionId: "chat-1",
		label: "Claude",
	}),
	"sessions.setMode": () => ({}),
	"settings.agentConfigs.list": () => [CONFIG],
	"workspaces.createSession": () => ({ workspace: { id: "ws-1" }, agents: [] }),
	"userSettings.get": () => ({ experimentalChat: chatSetting }),
	"environment.list": () => [
		{ id: "env-1", name: "main", repositories: [{ id: "repo-1" }] },
	],
	"cloudWorkspace.available": () => ({ available: true }),
	"cloudWorkspace.agentModes": () => [
		chatSetting ? CHAT_MODES : TERMINAL_MODES,
	],
	"cloudWorkspace.create": () => ({ id: "ws-cloud" }),
};

const call = async (path: string, _type: string, input: unknown) => {
	const answer = answers[path];
	if (!answer || (old && modeProcedures.has(path)))
		throw new Error(`No procedure found on path "${path}"`);
	calls[path] = input;
	return answer(input as never);
};
const host = createHostClient(call);
const ctx = {
	organizationId: "org-1",
	api: createApiClient(call),
	host: async () => host,
	workspaceHost: async () => host,
} as ToolContext;

beforeEach(() => {
	calls = {};
	chatSetting = true;
	old = false;
});

const launches = [
	{
		name: "agents_create",
		procedure: "agents.run",
		sent: { mode: "default", surface: "chat" },
		run: (mode?: string) =>
			agentsCreate.run(
				{ workspaceId: WORKSPACE_ID, agent: "claude", prompt: "Hi", mode },
				ctx,
			),
	},
	{
		name: "workspaces_create on a host",
		procedure: "workspaces.createSession",
		sent: { agents: [{ mode: "default", surface: "chat" }] },
		run: (mode?: string) =>
			workspacesCreate.run(
				{
					hostId: "host-1",
					session: true,
					agents: [{ agent: "claude", prompt: "Hi", mode }],
				},
				ctx,
			),
	},
	{
		name: "workspaces_create in the cloud",
		procedure: "cloudWorkspace.create",
		sent: { agent: "claude", mode: "default" },
		run: (mode?: string) =>
			workspacesCreate.run(
				{ agents: [{ agent: "claude", prompt: "Hi", mode }] },
				ctx,
			),
	},
];

for (const { name, procedure, sent, run } of launches) {
	test(`${name} carries the mode to the launch`, async () => {
		await run("default");
		expect(calls[procedure]).toMatchObject(sent);
	});

	test(`${name} launches nothing in an unknown mode, and names the valid ones`, async () => {
		await expect(run("yolo")).rejects.toMatchObject({
			message: 'Unknown mode "yolo" for Claude',
			hint: "Choose one of: default, bypassPermissions",
		});
		expect(calls[procedure]).toBeUndefined();
	});

	test(`${name} refuses a mode when the agent opens as a terminal`, async () => {
		chatSetting = false;
		await expect(run("default")).rejects.toThrow("opens as a terminal");
		expect(calls[procedure]).toBeUndefined();
	});

	test(`${name} refuses a mode an older server would drop, and still launches without one`, async () => {
		old = true;
		await expect(run("default")).rejects.toThrow("is too old");
		expect(calls[procedure]).toBeUndefined();
		await run();
		expect(calls[procedure]).toBeDefined();
	});
}

test("agents_create checks a resumed session's mode as a terminal launch", async () => {
	await expect(
		agentsCreate.run(
			{
				workspaceId: WORKSPACE_ID,
				agent: "claude",
				resumeSessionId: "native-1",
				mode: "default",
			},
			ctx,
		),
	).rejects.toThrow("opens as a terminal");
});

test("agents_list shows each agent's modes, and still lists the agents of an older host", async () => {
	expect(await agentsList.run({ hostId: "host-1" }, ctx)).toEqual([
		{
			...CONFIG,
			modes: CHAT_MODES.modes,
			defaultModeId: "bypassPermissions",
		},
	] as never);
	old = true;
	expect(await agentsList.run({ hostId: "host-1" }, ctx)).toEqual([
		CONFIG,
	] as never);
});

test("agents_list without a host shows what a cloud workspace can launch", async () => {
	expect(await agentsList.run({}, ctx)).toEqual([CHAT_MODES] as never);
});

test("sessions_set_mode changes the mode, or only reads it when none is given", async () => {
	const chat = { workspaceId: WORKSPACE_ID, sessionId: "chat-1" };
	const read = await sessionsSetMode.run(chat, ctx);
	expect(calls["sessions.setMode"]).toBeUndefined();
	expect(sessionsSetMode.summary?.(read, chat)).toBe(
		"Session chat-1 is in mode bypassPermissions. Modes on offer: default, bypassPermissions",
	);
	const change = { ...chat, mode: "bypassPermissions" };
	expect(await sessionsSetMode.run(change, ctx)).toMatchObject({
		modeId: "bypassPermissions",
	});
	expect(calls["sessions.setMode"]).toEqual(change);
});

test("sessions_set_mode asks for an update of a host without it", async () => {
	old = true;
	await expect(
		sessionsSetMode.run(
			{ workspaceId: WORKSPACE_ID, sessionId: "chat-1", mode: "default" },
			ctx,
		),
	).rejects.toThrow(/host is too old.*update host-service/);
});
