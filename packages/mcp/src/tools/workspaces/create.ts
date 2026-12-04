import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { MACHINE_SIZES, type MachineSize } from "@superset/shared/billing";
import {
	describeEnvironments,
	selectCloudEnvironment,
	startableCloudEnvironments,
} from "@superset/shared/cloud-environments";
import { z } from "zod";
import { agentSurfaceInput, resolveAgentSurface } from "../../agent-surface";
import type { McpContext } from "../../auth";
import { createMcpCaller } from "../../caller";
import { defineTool } from "../../define-tool";
import { hostServiceCall } from "../../host-service-client";
import { requireCloudUnlessHost } from "../../workspace-service-target";

const agentLaunchSchema = z.object({
	agent: z
		.string()
		.min(1)
		.describe(
			"Agent preset id (e.g. `claude`, `codex`, `superset`) or HostAgentConfig instance UUID.",
		),
	prompt: z.string().min(1).describe("Initial prompt the agent starts with."),
	model: z
		.string()
		.min(1)
		.optional()
		.describe(
			"Model for this launch. Supported values depend on the agent; omit to use its default.",
		),
	effort: z
		.string()
		.min(1)
		.optional()
		.describe(
			"Reasoning effort for this launch. Supported values depend on the agent; omit to use its default.",
		),
	attachmentIds: z
		.array(z.string().uuid())
		.optional()
		.describe(
			"Host-scoped attachment UUIDs. The host resolves these to absolute paths and appends them to the prompt.",
		),
	surface: agentSurfaceInput.describe(
		"Host only: open the agent as a `chat` or a `terminal`. Omit to follow the user's chat setting, as the desktop app does; a cloud workspace always follows it. The host opens a terminal for an agent it cannot chat with.",
	),
});

export function register(server: McpServer): void {
	defineTool(server, {
		name: "workspaces_create",
		title: "Create workspace",
		annotations: {
			readOnlyHint: false,
			destructiveHint: false,
			openWorldHint: true,
		},
		description:
			"Create a workspace. Without hostId it is a cloud workspace: it starts from `environment` (by id — a create without one, when several exist, fails listing the ids; its repositories are the checkouts; required when several environments have repositories), runs on Paradev's infrastructure so it keeps going when the user's laptop sleeps, and returns as soon as its row exists in status 'provisioning' — poll workspaces_list until it is 'awake'. It bills until deleted, so call workspaces_delete when the work is done. A cloud workspace takes `name`, `branch`, `machineSize` and at most one entry in `agents` (claude or codex); host-only fields are rejected. With hostId it is created on that host (see hosts_list) and needs `projectId` or `session: true`: use the current workspace's project unless the user says otherwise, and a session only when the user asks for one. `checkout: local` shares the project checkout without switching branches; omit checkout for an isolated worktree with a branch or PR. `agents` spawns agents once the workspace is ready (the equivalent of agents_create) and `command` runs a one-off shell command.",
		inputSchema: {
			checkout: z
				.enum(["worktree", "local"])
				.optional()
				.describe(
					"Where files live. Local shares the project checkout; worktree creates an isolated checkout.",
				),
			projectId: z
				.string()
				.uuid()
				.optional()
				.describe(
					"Project UUID, required on a host unless `session` is true. Use the current workspace's project (its row in workspaces_list with hostId) unless the user names another; projects_list lists all.",
				),
			session: z
				.boolean()
				.optional()
				.describe(
					"Host only: true creates a project-less session (managed scratch folder) instead of a project workspace. Only when the user asks for a session; cannot be combined with `projectId`.",
				),
			name: z
				.string()
				.min(1)
				.optional()
				.describe(
					"Workspace name. Required on a host; a cloud workspace without one is named from its agent's prompt.",
				),
			environment: z
				.string()
				.min(1)
				.optional()
				.describe(
					"Cloud only: id of the environment the workspace starts from. Required when several environments have repositories.",
				),
			machineSize: z
				.enum(MACHINE_SIZES)
				.optional()
				.describe(
					"Cloud only: size of the machine. `small` (2 vCPU, 4 GB) for light work such as triage, review or answering questions; `medium` (4 vCPU, 8 GB) for most coding work; `large` (8 vCPU, 16 GB) for big builds, large test suites or heavy compiles. `xlarge` and `2xlarge` only where the organization's plan includes them. Omit it to use the environment's size, else the organization's default.",
				),
			branch: z
				.string()
				.min(1)
				.optional()
				.describe(
					"Git branch the workspace tracks. Omit for a local checkout.",
				),
			pr: z
				.number()
				.int()
				.positive()
				.optional()
				.describe(
					"Pull request number — server checks out the verified PR head and derives the branch.",
				),
			baseBranch: z
				.string()
				.optional()
				.describe(
					"Branch to fork from when `branch` does not exist (defaults to project default). Ignored when `pr` is set.",
				),
			hostId: z
				.string()
				.min(1)
				.optional()
				.describe(
					"Host machineId to create the workspace on. Omit for a cloud workspace (accounts with cloud workspaces only).",
				),
			taskId: z
				.string()
				.uuid()
				.optional()
				.describe("Optional Paradev task id to link to the new workspace."),
			agents: z
				.array(agentLaunchSchema)
				.optional()
				.describe(
					"Agents to spawn in the workspace immediately after creation.",
				),
			command: z
				.string()
				.min(1)
				.optional()
				.describe("Shell command to run in the new worktree after creation."),
		},
		handler: async (input, ctx) => {
			if (!input.hostId) {
				await requireCloudUnlessHost(input, ctx);
				return createInCloud(input, ctx);
			}
			const hostId = input.hostId;
			if (input.session && input.projectId !== undefined) {
				throw new Error("`session` cannot be combined with `projectId`");
			}
			if (!input.session && input.projectId === undefined) {
				throw new Error(
					"Pass `projectId` (the current workspace's is in workspaces_list with hostId; projects_list shows all) or `session: true` for a project-less scratch folder",
				);
			}
			for (const field of ["environment", "machineSize"] as const) {
				if (input[field] !== undefined) {
					throw new Error(
						`\`${field}\` applies to cloud workspaces; omit hostId to create one`,
					);
				}
			}
			if (input.name === undefined) {
				throw new Error("`name` is required for a workspace on a host");
			}
			const name = input.name;
			if (input.checkout === "local") {
				for (const field of ["branch", "pr", "baseBranch"] as const) {
					if (input[field] !== undefined)
						throw new Error(`${field} cannot be combined with checkout local`);
				}
			}
			if (input.session) {
				for (const [field, value] of [
					["checkout", input.checkout],
					["branch", input.branch],
					["pr", input.pr],
					["baseBranch", input.baseBranch],
					["taskId", input.taskId],
				] as const) {
					if (value !== undefined) {
						throw new Error(
							`\`${field}\` requires \`projectId\` — sessions are project-less scratch folders with no git branch semantics`,
						);
					}
				}
				return hostServiceCall<{
					workspace: {
						id: string;
						projectId: string | null;
						name: string;
						branch: string;
					};
					terminals: Array<{ terminalId: string; label?: string }>;
					agents: Array<
						| {
								ok: true;
								kind: "terminal";
								sessionId: string;
								label: string;
								chatSessionId?: string;
						  }
						| { ok: false; error: string }
					>;
				}>(
					{
						relayUrl: ctx.relayUrl,
						organizationId: ctx.organizationId,
						hostId,
						jwt: ctx.bearerToken,
					},
					"workspaces.createSession",
					"mutation",
					{
						name,
						agents: await withAgentSurfaces(ctx, input.agents),
						command: input.command,
					},
				);
			}
			return hostServiceCall<{
				workspace: {
					id: string;
					projectId: string;
					name: string;
					branch: string;
				};
				terminals: Array<{ terminalId: string; label?: string }>;
				agents: Array<
					| {
							ok: true;
							kind: "terminal";
							sessionId: string;
							label: string;
							chatSessionId?: string;
					  }
					| { ok: false; error: string }
				>;
				alreadyExists: boolean;
			}>(
				{
					relayUrl: ctx.relayUrl,
					organizationId: ctx.organizationId,
					hostId,
					jwt: ctx.bearerToken,
				},
				input.checkout === "local"
					? "workspaces.createLocal"
					: "workspaces.create",
				"mutation",
				{
					projectId: input.projectId,
					checkout: input.checkout,
					name,
					branch: input.branch,
					pr: input.pr,
					baseBranch: input.baseBranch,
					taskId: input.taskId,
					agents: await withAgentSurfaces(ctx, input.agents),
					command: input.command,
				},
			);
		},
	});
}

async function withAgentSurfaces(
	ctx: McpContext,
	agents: Array<z.infer<typeof agentLaunchSchema>> | undefined,
) {
	if (!agents?.length) return agents;
	const fallback = agents.every((agent) => agent.surface)
		? undefined
		: await resolveAgentSurface(ctx, undefined);
	return agents.map((agent) => ({
		...agent,
		surface: agent.surface ?? fallback,
	}));
}

async function createInCloud(
	input: {
		name?: string;
		branch?: string;
		environment?: string;
		machineSize?: MachineSize;
		projectId?: string;
		session?: boolean;
		checkout?: string;
		pr?: number;
		baseBranch?: string;
		taskId?: string;
		command?: string;
		agents?: Array<z.infer<typeof agentLaunchSchema>>;
	},
	ctx: McpContext,
) {
	for (const [field, value] of [
		["projectId", input.projectId],
		["session", input.session || undefined],
		["checkout", input.checkout],
		["pr", input.pr],
		["baseBranch", input.baseBranch],
		["taskId", input.taskId],
		["command", input.command],
	] as const) {
		if (value !== undefined) {
			throw new Error(
				`\`${field}\` applies to a workspace on a host; pass hostId, or drop it for a cloud workspace`,
			);
		}
	}
	const [launch, ...extra] = input.agents ?? [];
	if (launch?.surface) {
		throw new Error(
			"`surface` applies to a workspace on a host; a cloud workspace's agent follows the user's chat setting",
		);
	}
	if (extra.length > 0 || launch?.attachmentIds?.length) {
		throw new Error(
			"A cloud workspace launches at most one agent, without attachments",
		);
	}

	const caller = createMcpCaller(ctx);
	const environments = await caller.environment.list({
		organizationId: ctx.organizationId,
	});
	const startable = startableCloudEnvironments(environments);
	const environment = selectCloudEnvironment(environments, input.environment);
	if (!environment || !startable.includes(environment)) {
		throw new Error(
			startable.length === 0
				? "No environment with repositories in this organization. Create one in Settings → Environments."
				: `${environment ? `Environment "${environment.name}" has no repositories` : input.environment === undefined ? "Several environments have repositories; pass environment" : `No environment ${input.environment}`}. Start from one of: ${describeEnvironments(startable)}`,
		);
	}

	return caller.cloudWorkspace.create({
		organizationId: ctx.organizationId,
		environmentId: environment.id,
		...(input.name ? { name: input.name } : {}),
		...(input.branch ? { branch: input.branch } : {}),
		...(input.machineSize ? { machineSize: input.machineSize } : {}),
		...(launch
			? {
					agent: launch.agent,
					prompt: launch.prompt,
					...(launch.model ? { model: launch.model } : {}),
					...(launch.effort ? { effort: launch.effort } : {}),
				}
			: {}),
	});
}
