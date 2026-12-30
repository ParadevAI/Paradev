import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { MachineSize } from "@superset/shared/billing";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import { workspaceLinks } from "../../../lib/open-url";
import createWorkspaceCommand from "./command";

let localCreateError: Error | undefined;
let createProcedure: string | undefined;
let createInput: Record<string, unknown> | undefined;
let sessionInput: Record<string, unknown> | undefined;

let cloudAvailable = false;
let experimentalChat = false;
let hostWorkspaces: Array<{ id: string; projectId: string | null }> = [];
const WORKSPACE_ENV_KEYS = [
	"SUPERSET_WORKSPACE_ID",
	"PARADEV_WORKSPACE_ID",
] as const;
const savedWorkspaceEnv = WORKSPACE_ENV_KEYS.map(
	(key) => [key, process.env[key]] as const,
);

withLocalHostService("org-1", {
	"workspace.list": () => hostWorkspaces,
	"agents.modes": () => [
		{
			agentId: "config-1",
			label: "Claude",
			surface: "chat",
			modes: [{ id: "default", label: "Ask for approval" }],
		},
	],
	"workspaces.createLocal": (input) => {
		createProcedure = "createLocal";
		if (localCreateError) throw localCreateError;
		createInput = input;
		return {
			workspace: { id: "ws-local", name: "local" },
			alreadyExists: false,
		};
	},
	"workspaces.createSession": (input) => {
		sessionInput = input;
		return { workspace: { id: "ws-session", name: "scratch" } };
	},
	"workspaces.create": (input) => {
		createProcedure = "create";
		createInput = input;
		return {
			workspace: { id: "ws-1", name: "agent-effort" },
			alreadyExists: false,
		};
	},
});

function invoke(
	overrides: {
		agent?: string;
		prompt?: string;
		effort?: string;
		mode?: string;
		tag?: string[];
		project?: string | undefined;
		session?: boolean;
		local?: boolean;
		branch?: string | undefined;
		model?: string;
		checkout?: string;
		pr?: number;
		machineSize?: MachineSize;
	} = {},
) {
	return createWorkspaceCommand.run({
		ctx: {
			api: {
				cloudWorkspace: {
					available: { query: async () => ({ available: cloudAvailable }) },
				},
				userSettings: {
					get: { query: async () => ({ experimentalChat }) },
				},
			},
			config: { organizationId: "org-1" },
			bearer: "bearer",
		} as never,
		args: {} as never,
		options: {
			local: true,
			project: "project-1",
			name: "agent-effort",
			branch: "agent/effort",
			...overrides,
		} as never,
		signal: new AbortController().signal,
	});
}

beforeEach(() => {
	for (const key of WORKSPACE_ENV_KEYS) delete process.env[key];
});

afterEach(() => {
	experimentalChat = false;
	for (const [key, value] of savedWorkspaceEnv) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
	hostWorkspaces = [];
	cloudAvailable = false;
	createInput = undefined;
	createProcedure = undefined;
	localCreateError = undefined;
	sessionInput = undefined;
});

describe("workspaces create", () => {
	test("forwards --mode with the agent, and refuses it without one", async () => {
		await invoke({ agent: "claude", prompt: "Hi", mode: "default" });
		expect(createInput?.agents).toMatchObject([{ mode: "default" }]);
		for (const mode of ["default", ""])
			await expect(invoke({ mode })).rejects.toThrow("--mode requires --agent");
	});

	for (const session of [undefined, false]) {
		test(`rejects missing project when session is ${session}`, async () => {
			await expect(
				invoke({ project: undefined, branch: undefined, session }),
			).rejects.toThrow(/Specify --project or --session/);
			expect(createInput).toBeUndefined();
			expect(sessionInput).toBeUndefined();
		});
	}

	test("defaults the project to the current workspace's project on the same host", async () => {
		process.env.SUPERSET_WORKSPACE_ID = "ws-current";
		hostWorkspaces = [{ id: "ws-current", projectId: "project-current" }];
		await invoke({ project: undefined });
		expect(createInput?.projectId).toBe("project-current");
		expect(sessionInput).toBeUndefined();
	});

	for (const [label, rows] of [
		["is a project-less session", [{ id: "ws-current", projectId: null }]],
		["is not on the target host", []],
	] as const) {
		test(`still requires --project or --session when the current workspace ${label}`, async () => {
			process.env.SUPERSET_WORKSPACE_ID = "ws-current";
			hostWorkspaces = [...rows];
			await expect(
				invoke({ project: undefined, branch: undefined }),
			).rejects.toThrow(/Specify --project or --session/);
			expect(createInput).toBeUndefined();
			expect(sessionInput).toBeUndefined();
		});
	}

	test("rejects --session with --project", async () => {
		await expect(invoke({ session: true })).rejects.toThrow(
			/--session cannot be combined with --project/,
		);
		expect(createInput).toBeUndefined();
		expect(sessionInput).toBeUndefined();
	});

	test("rejects --session when the account's default location is the cloud", async () => {
		cloudAvailable = true;
		await expect(
			invoke({ project: undefined, session: true, local: false }),
		).rejects.toThrow(/--session does not apply to a cloud workspace/);
		expect(createInput).toBeUndefined();
		expect(sessionInput).toBeUndefined();
	});

	test("creates a session only with explicit --session", async () => {
		await invoke({ project: undefined, branch: undefined, session: true });
		expect(sessionInput).toMatchObject({ name: "agent-effort" });
		expect(createInput).toBeUndefined();
	});

	for (const [kind, overrides, id] of [
		["worktree", {}, "ws-1"],
		["local checkout", { checkout: "local", branch: undefined }, "ws-local"],
		[
			"session",
			{ project: undefined, branch: undefined, session: true },
			"ws-session",
		],
	] as const) {
		test(`reports the new ${kind} workspace's desktop and web links`, async () => {
			const links = workspaceLinks(id);
			const result = (await invoke(overrides)) as {
				data: Record<string, unknown>;
				message: string;
			};
			expect(result.data).toMatchObject(links);
			expect(result.message.split("\n").at(-1)).toBe(links.webUrl);
		});
	}

	test("forwards model to the agent launched with the workspace", async () => {
		await invoke({
			agent: "claude",
			prompt: "Implement the feature",
			model: "sonnet",
		});

		expect(createInput).toMatchObject({
			agents: [
				{
					agent: "claude",
					prompt: "Implement the feature",
					model: "sonnet",
				},
			],
		});
	});

	test("launches the agent as a chat when the user's chat setting is on", async () => {
		experimentalChat = true;
		await invoke({ agent: "claude", prompt: "Implement the feature" });
		expect(createInput).toMatchObject({ agents: [{ surface: "chat" }] });
	});

	test("forwards effort to the agent launched with the workspace", async () => {
		await invoke({
			agent: "claude",
			prompt: "Implement the feature",
			effort: "high",
		});

		expect(createInput).toMatchObject({
			agents: [
				{
					agent: "claude",
					prompt: "Implement the feature",
					effort: "high",
				},
			],
		});
	});

	test("rejects effort when no agent is selected", async () => {
		await expect(invoke({ effort: "high" })).rejects.toThrow(
			/--effort requires --agent/,
		);
		expect(createInput).toBeUndefined();
	});

	test("forwards repeatable --tag values as the tags set", async () => {
		await invoke({ tag: ["Perf Work", "infra"] });
		expect(createInput).toMatchObject({ tags: ["Perf Work", "infra"] });
	});

	test("omits tags entirely when --tag is not passed", async () => {
		await invoke();
		expect(createInput).not.toHaveProperty("tags");
	});

	test("rejects --tag on a project-less session", async () => {
		await expect(
			invoke({
				project: undefined,
				session: true,
				branch: undefined,
				tag: ["perf"],
			}),
		).rejects.toThrow(/--tag requires --project/);
		expect(createInput).toBeUndefined();
	});

	test("rejects model when no agent is selected", async () => {
		await expect(invoke({ model: "sonnet" })).rejects.toThrow(
			/--model requires --agent/,
		);
		expect(createInput).toBeUndefined();
	});

	test("--checkout local sends the local checkout and no branch", async () => {
		await invoke({ checkout: "local", branch: undefined });
		expect(createProcedure).toBe("createLocal");
		expect(createInput?.checkout).toBe("local");
		expect(createInput?.branch).toBeUndefined();
	});

	test("does not fall back to worktree creation when an older host lacks local creation", async () => {
		localCreateError = new Error(
			"No procedure found on path workspaces.createLocal",
		);
		await expect(
			invoke({ checkout: "local", branch: undefined }),
		).rejects.toThrow("No procedure found");
		expect(createProcedure).toBe("createLocal");
		expect(createInput).toBeUndefined();
	});

	test("omits checkout entirely for the default worktree create", async () => {
		await invoke();
		expect(createProcedure).toBe("create");
		expect(createInput).not.toHaveProperty("checkout");
	});

	test("rejects --branch alongside --checkout local", async () => {
		await expect(invoke({ checkout: "local" })).rejects.toThrow(
			/cannot be combined with --checkout local/,
		);
	});

	test("rejects --pr alongside --checkout local", async () => {
		await expect(
			invoke({ checkout: "local", branch: undefined, pr: 12 }),
		).rejects.toThrow(/cannot be combined with --checkout local/);
	});

	test("rejects an unknown --checkout value", async () => {
		await expect(invoke({ checkout: "clone" })).rejects.toThrow(
			/Unknown checkout/,
		);
	});

	test("rejects --machine-size for a workspace on a host", async () => {
		await expect(invoke({ machineSize: "small" })).rejects.toThrow(
			/--machine-size applies to cloud workspaces/,
		);
		expect(createInput).toBeUndefined();
	});

	test("rejects --checkout on a project-less session", async () => {
		await expect(
			invoke({
				checkout: "local",
				project: undefined,
				branch: undefined,
				session: true,
			}),
		).rejects.toThrow(/--checkout requires --project/);
	});
});
