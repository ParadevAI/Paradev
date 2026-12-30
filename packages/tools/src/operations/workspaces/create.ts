import { toLaunchResult } from "@superset/shared/agent-run-result";
import { MACHINE_SIZES } from "@superset/shared/billing";
import {
	describeEnvironments,
	selectCloudEnvironment,
	startableCloudEnvironments,
} from "@superset/shared/cloud-environments";
import { TRPCClientError } from "@trpc/client";
import { z } from "zod";
import type { ToolContext } from "../../context";
import { ToolError } from "../../errors";
import { resolveAgentSurface } from "../../lib/agent-surface";
import { defineOperation } from "../../operation";
import { launchModeInput, requireLaunchMode } from "../agents/inputs";
import { HOST_HINT, requireCloudUnlessHost } from "./require-cloud";

const agentLaunchInput = z.object({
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
	mode: launchModeInput,
	attachmentIds: z
		.array(z.string().uuid())
		.optional()
		.describe(
			"Host only: host-scoped attachment UUIDs. The host resolves these to absolute paths and appends them to the prompt.",
		),
});

const input = z.object({
	hostId: z
		.string()
		.min(1)
		.optional()
		.describe(
			"Host machineId to create the workspace on. Omit for a cloud workspace (accounts with cloud workspaces only).",
		),
	checkout: z
		.enum(["worktree", "local"])
		.optional()
		.describe(
			"Host only: where files live. Local shares the project checkout without switching branches; worktree (the default) creates an isolated checkout.",
		),
	projectId: z
		.string()
		.min(1)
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
			"Workspace name. Required for a project workspace on a host; a cloud workspace without one is named from its agent's prompt.",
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
			"Host: git branch the workspace tracks; omit for a local checkout. Cloud: the same as `baseBranch`, since a cloud workspace always works on a new branch of its own.",
		),
	pr: z
		.number()
		.int()
		.positive()
		.optional()
		.describe(
			"Host only: pull request number — the host checks out the verified PR head and derives the branch.",
		),
	baseBranch: z
		.string()
		.min(1)
		.optional()
		.describe(
			"Branch to start from. On a host: used when `branch` does not exist (defaults to the project default; ignored when `pr` is set). In the cloud: the branch the workspace's new branch is cut from (defaults to the repository default).",
		),
	skipBranchPrefix: z
		.boolean()
		.optional()
		.describe(
			"Host only: use `branch` exactly as given instead of namespacing it under the project branch prefix.",
		),
	taskId: z
		.string()
		.min(1)
		.optional()
		.describe(
			"Host only: Paradev task id to link to the new workspace. Without `branch`, the task's provider branch name is used.",
		),
	tags: z
		.array(z.string().min(1))
		.optional()
		.describe(
			'Reuse an existing tag for the effort when possible, e.g. ["auth-migration"] for all workers and follow-ups. Omit for project-less sessions.',
		),
	agents: z
		.array(agentLaunchInput)
		.optional()
		.describe(
			"Agents to spawn in the workspace immediately after creation (the equivalent of agents_create). A cloud workspace takes at most one, claude or codex.",
		),
	attachmentFileIds: z
		.array(z.string().min(1))
		.optional()
		.describe(
			"Cloud only: ids of files uploaded to Paradev's storage, given to the agent in `agents`.",
		),
	command: z
		.string()
		.min(1)
		.optional()
		.describe(
			"Host only: shell command to run in the new workspace after creation.",
		),
});

type Input = z.output<typeof input>;

export const workspacesCreate = defineOperation({
	name: "workspaces_create",
	cli: ["workspaces", "create"],
	title: "Create workspace",
	description:
		"Create a workspace. Use a shared tag in `tags` to group related workspaces in a sidebar folder within each project. Without hostId it is a cloud workspace: it starts from `environment` (by id — a create without one, when several exist, fails listing the ids; its repositories are the checkouts; required when several environments have repositories), runs on Paradev's infrastructure so it keeps going when the user's laptop sleeps, and returns as soon as its row exists in status 'provisioning' — poll workspaces_list until it is 'awake'. It bills until archived, so call workspaces_archive when the work is done. A cloud workspace takes `name`, `baseBranch`, `machineSize`, `tags` and at most one entry in `agents` (claude or codex); host-only fields are rejected. With hostId it is created on that host (see hosts_list) and needs `projectId` or `session: true`: use the current workspace's project unless the user says otherwise, and a session only when the user asks for one. `checkout: local` shares the project checkout without switching branches; omit checkout for an isolated worktree with a branch, PR or task. `agents` spawns agents once the workspace is ready (the equivalent of agents_create): each opens as a chat when the user's chat setting is on and the agent supports chat, else as a terminal, and its result says which. `command` runs a one-off shell command. With an existing branch on the host, the result has `alreadyExists: true` and the workspace is reused. A reused workspace can retain its original tags. Check them with workspaces_list on that host.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input,
	async run(input, ctx) {
		if (!input.hostId) {
			await requireCloudUnlessHost(ctx, input.hostId);
			return createInCloud(input, ctx);
		}
		return createOnHost(input, input.hostId, ctx);
	},
});

async function createOnHost(input: Input, hostId: string, ctx: ToolContext) {
	if (input.session && input.projectId !== undefined) {
		throw new ToolError("`session` cannot be combined with `projectId`");
	}
	if (!input.session && input.projectId === undefined) {
		throw new ToolError(
			"Pass `projectId` or `session: true`",
			"The current workspace's project is in workspaces_list with hostId; projects_list shows all. A session is a project-less scratch folder",
		);
	}
	for (const field of [
		"environment",
		"machineSize",
		"attachmentFileIds",
	] as const) {
		if (input[field] !== undefined) {
			throw new ToolError(
				`\`${field}\` applies to cloud workspaces`,
				"Omit the host to create one in the cloud",
			);
		}
	}
	if (input.session) {
		for (const [field, value] of [
			["checkout", input.checkout],
			["branch", input.branch],
			["pr", input.pr],
			["baseBranch", input.baseBranch],
			["taskId", input.taskId],
			["skipBranchPrefix", input.skipBranchPrefix || undefined],
			["tags", input.tags?.length ? input.tags : undefined],
		] as const) {
			if (value !== undefined) {
				throw new ToolError(
					`\`${field}\` requires \`projectId\``,
					"Sessions are project-less scratch folders with no git branch semantics",
				);
			}
		}
	} else if (input.checkout === "local") {
		for (const [field, value] of [
			["branch", input.branch],
			["pr", input.pr],
			["baseBranch", input.baseBranch],
			["skipBranchPrefix", input.skipBranchPrefix || undefined],
		] as const) {
			if (value !== undefined) {
				throw new ToolError(
					`\`${field}\` cannot be combined with checkout local`,
					"A local workspace uses the project's checkout as it is; use checkout worktree to check out a branch",
				);
			}
		}
	}
	if (!input.session && input.name === undefined) {
		throw new ToolError("`name` is required for a project workspace on a host");
	}

	const host = await ctx.host(hostId);
	const agents = input.agents?.length
		? await withAgentSurfaces(ctx, input.agents)
		: undefined;
	for (const { agent, mode, surface } of agents ?? []) {
		if (mode) {
			await requireLaunchMode("host", mode, () =>
				host.agents.modes.query({ agent, surface }),
			);
		}
	}
	if (input.session) {
		return withLaunchResults(
			await host.workspaces.createSession.mutate({
				name: input.name,
				agents,
				command: input.command,
			}),
		);
	}
	const create =
		input.checkout === "local"
			? host.workspaces.createLocal
			: host.workspaces.create;
	return withLaunchResults(
		await create.mutate({
			projectId: input.projectId as string,
			name: input.name as string,
			...(input.checkout === "local" ? { checkout: "local" as const } : {}),
			branch: input.branch,
			pr: input.pr,
			taskId: input.taskId,
			baseBranch: input.baseBranch,
			skipBranchPrefix: input.skipBranchPrefix,
			agents,
			command: input.command,
			...(input.tags?.length ? { tags: input.tags } : {}),
		}),
	);
}

async function createInCloud(input: Input, ctx: ToolContext) {
	for (const [field, value] of [
		["projectId", input.projectId],
		["session", input.session || undefined],
		["checkout", input.checkout],
		["pr", input.pr],
		["taskId", input.taskId],
		["skipBranchPrefix", input.skipBranchPrefix || undefined],
		["command", input.command],
	] as const) {
		if (value !== undefined) {
			throw new ToolError(
				`\`${field}\` applies to a workspace on a host`,
				`${HOST_HINT}, or drop it for a cloud workspace`,
			);
		}
	}
	if (input.branch && input.baseBranch && input.branch !== input.baseBranch) {
		throw new ToolError(
			"Pass `baseBranch` alone for a cloud workspace",
			"A cloud workspace always works on a new branch of its own, cut from `baseBranch`",
		);
	}
	const [launch, ...extra] = input.agents ?? [];
	if (extra.length > 0 || launch?.attachmentIds?.length) {
		throw new ToolError(
			"A cloud workspace launches at most one agent, without host attachments",
			"Pass its files as attachmentFileIds",
		);
	}
	if (input.attachmentFileIds?.length && !launch) {
		throw new ToolError(
			"`attachmentFileIds` needs an agent",
			"Pass the agent in `agents`, or drop the attachments",
		);
	}

	const environments = await ctx.api.environment.list
		.query({ organizationId: ctx.organizationId })
		.catch(rethrowWithHostHint);
	const environment = selectEnvironment(environments, input.environment);
	const baseBranch = input.baseBranch ?? input.branch;
	if (launch?.mode) {
		await requireLaunchMode("api", launch.mode, () =>
			ctx.api.cloudWorkspace.agentModes.query({
				organizationId: ctx.organizationId,
				agent: launch.agent,
			}),
		);
	}

	return ctx.api.cloudWorkspace.create
		.mutate({
			organizationId: ctx.organizationId,
			environmentId: environment.id,
			...(input.name ? { name: input.name } : {}),
			...(baseBranch ? { branch: baseBranch } : {}),
			...(input.machineSize ? { machineSize: input.machineSize } : {}),
			...(launch
				? {
						agent: launch.agent,
						prompt: launch.prompt,
						...(launch.model ? { model: launch.model } : {}),
						...(launch.effort ? { effort: launch.effort } : {}),
						...(launch.mode ? { mode: launch.mode } : {}),
					}
				: {}),
			...(input.attachmentFileIds?.length
				? { attachmentFileIds: input.attachmentFileIds }
				: {}),
			...(input.tags?.length ? { tags: input.tags } : {}),
		})
		.catch(rethrowWithHostHint);
}

/** Environments are created in the app, so a miss lists the ones that exist. */
export function selectEnvironment<
	T extends Parameters<typeof startableCloudEnvironments>[0][number],
>(environments: T[], requested: string | undefined): T {
	const startable = startableCloudEnvironments(environments);
	if (startable.length === 0) {
		throw new ToolError(
			"No environment with repositories in this organization",
			"Create one in Settings → Environments, or with: paradev environments create",
		);
	}
	const selected = selectCloudEnvironment(environments, requested);
	if (!selected || !startable.includes(selected)) {
		throw new ToolError(
			selected
				? `Environment "${selected.name}" has no repositories`
				: requested === undefined
					? "Several environments in this organization; pass environment"
					: `No environment ${requested} in this organization`,
			`Start from one of: ${describeEnvironments(startable)}`,
		);
	}
	return selected;
}

/** Without cloud access the cloud is refused; point at the hosts. */
function rethrowWithHostHint(error: unknown): never {
	if (error instanceof TRPCClientError && error.data?.code === "FORBIDDEN") {
		throw new ToolError(error.message, HOST_HINT);
	}
	throw error;
}

async function withAgentSurfaces(
	ctx: ToolContext,
	agents: Array<z.output<typeof agentLaunchInput>>,
) {
	const surface = await resolveAgentSurface(ctx.api);
	return agents.map((agent) => ({ ...agent, surface }));
}

function withLaunchResults<
	T extends {
		agents?: Array<
			| ({ ok: true } & Parameters<typeof toLaunchResult>[0])
			| { ok: false; error: string }
		>;
	},
>(result: T) {
	return {
		...result,
		agents: result.agents?.map((agent) =>
			agent.ok ? { ok: true as const, ...toLaunchResult(agent) } : agent,
		),
	};
}

export type HostCreateResult = Awaited<ReturnType<typeof createOnHost>>;
export type CloudCreateResult = Awaited<ReturnType<typeof createInCloud>>;
