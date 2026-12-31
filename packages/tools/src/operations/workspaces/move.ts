import { MACHINE_SIZES } from "@superset/shared/billing";
import {
	describeEnvironments,
	environmentsForRepository,
	startableCloudEnvironments,
} from "@superset/shared/cloud-environments";
import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { z } from "zod";
import type { HostClient, ToolContext } from "../../context";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";

const MAX_CONTINUE_WITH_LENGTH = 20_000;

/** How the agents that a move finds in a turn go on, for every operation that moves chats. */
export const continueInput = {
	continue: z
		.boolean()
		.optional()
		.describe(
			"True makes each agent that is in a turn when the move starts go on with its work: at the destination, or on the computer when its chat does not move. Without it, the moved chats wait at the destination for the person's next message.",
		),
	continueWith: z
		.string()
		.trim()
		.min(1)
		.max(MAX_CONTINUE_WITH_LENGTH)
		.optional()
		.describe(
			"What is left to do, in your words: the agents that go on get it as a note. Implies `continue`. Write it for a reader that has only the chat's history: the next steps, and what you were about to run.",
		),
};

/** How long the turns that are running get to end before the move stops them. */
const TURN_GRACE_MS = 120_000;

/** What a host's move procedures take for `continueInput`. */
export function continueRequest(input: {
	continue?: boolean;
	continueWith?: string;
}) {
	return {
		...(input.continue || input.continueWith ? { resumeStopped: true } : {}),
		...(input.continueWith ? { continuationNote: input.continueWith } : {}),
		turnGraceMs: TURN_GRACE_MS,
	};
}

export const END_YOUR_TURN =
	" An agent in this workspace: end your turn now. A message tells you where you are when you go on.";

const input = z.object({
	id: z.string().min(1).describe("UUID of the workspace to move."),
	hostId: z
		.string()
		.trim()
		.min(1)
		.describe(
			"Host machineId of the computer the workspace is on (see hosts_list). A cloud workspace does not move with this tool.",
		),
	to: z
		.string()
		.trim()
		.min(1)
		.describe(
			"Where it goes: `cloud` for a new cloud workspace, or the machineId of another of the person's computers (see hosts_list).",
		),
	environment: z
		.string()
		.min(1)
		.optional()
		.describe(
			"To the cloud only: id of the environment the new cloud workspace starts from. Omit it when one environment opens the workspace's repository.",
		),
	machineSize: z
		.enum(MACHINE_SIZES)
		.optional()
		.describe(
			"To the cloud only: size of the machine. Omit it to use the environment's size, else the organization's default.",
		),
	name: z
		.string()
		.trim()
		.min(1)
		.max(200)
		.optional()
		.describe("Name of the new workspace. Defaults to this workspace's name."),
	...continueInput,
	confirm: z
		.literal(true)
		.describe("Must be true, after the person agreed to this move."),
});

type Input = z.output<typeof input>;

export const workspacesMove = defineOperation({
	name: "workspaces_move",
	cli: ["workspaces", "move"],
	title: "Move workspace",
	description:
		"Move (teleport) a workspace from a computer to the cloud or to another of the person's computers. Ask the person before you call it, unless they asked for this move themselves, then pass `confirm: true`. Call it at a safe point, then end your turn when you run in one of the workspace's chats: the move waits up to two minutes for the turns that are running to end, then stops them. A new message in a chat in that time cancels the move, and so do subagents that are still at work when it ends. With `continue: true` the agents that were in a turn go on with their work at the destination, or on the computer when their chat does not move or the move fails, where they also get the reason (`continues` in the result says whether the computer can do that); put what is left to do in `continueWith`. Without it the chats wait at the destination for the person's next message. The workspace's work, uncommitted changes included, is pushed to a new branch on its GitHub remote; a new workspace starts from that branch at the destination, and each Claude chat continues there. Terminals and chats of other agents stay on the computer. A move to the cloud starts a cloud workspace, which bills until it is archived. Returns once the move is recorded; the computer carries it out. Follow it with workspaces_move_status.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: true,
	},
	input,
	async run(input, ctx) {
		assertMoveRequest(input);
		const toCloud = isCloud(input.to);
		const host = await ctx.host(input.hostId);
		const destination = toCloud
			? {
					kind: "cloud" as const,
					environmentId: await cloudEnvironmentId(input, ctx, host),
					...(input.machineSize ? { machineSize: input.machineSize } : {}),
				}
			: { kind: "computer" as const, hostId: input.to };
		const moved = await host.teleport.moveWorkspace
			.mutate({
				workspaceId: input.id,
				...(input.name ? { name: input.name } : {}),
				destination,
				...continueRequest(input),
			})
			.catch((error: unknown) => {
				if (isMissingProcedureError(error)) {
					throw new ToolError(
						`Host ${input.hostId} cannot move workspaces`,
						"Update Paradev on that computer",
					);
				}
				throw error;
			});
		return {
			workspaceMoveId: moved.workspaceMoveId,
			workspaceId: input.id,
			destination,
			// A host that predates `resumeStopped` moves the workspace and leaves its agents stopped.
			continues: moved.resumesStopped === true,
		};
	},
	summary: ({ workspaceMoveId, workspaceId, destination, continues }, input) =>
		`Moving workspace ${workspaceId} to ${
			destination.kind === "cloud" ? "the cloud" : `host ${destination.hostId}`
		} (move ${workspaceMoveId}).${
			(input.continue || input.continueWith) && !continues
				? " Its agents will not continue there: update Paradev on the computer."
				: ""
		}${
			continues ? END_YOUR_TURN : ""
		} Follow it with: paradev workspaces move-status ${workspaceId}`,
});

function isCloud(hostId: string): boolean {
	return hostId.toLowerCase() === CLOUD_HOST_ID;
}

/** Refuses a move that cannot start, before a host is reached or the person is asked. */
export function assertMoveRequest(
	input: Pick<Input, "hostId" | "to" | "environment" | "machineSize">,
): void {
	if (isCloud(input.hostId)) {
		throw new ToolError(
			"A cloud workspace does not move with this tool",
			"Move a cloud workspace to a computer from the desktop app",
		);
	}
	if (isCloud(input.to)) return;
	if (input.to === input.hostId) {
		throw new ToolError("The workspace is already on that host");
	}
	for (const field of ["environment", "machineSize"] as const) {
		if (input[field] !== undefined) {
			throw new ToolError(
				`\`${field}\` applies to a move to the cloud`,
				"Drop it, or move to the cloud",
			);
		}
	}
}

async function cloudEnvironmentId(
	input: Input,
	ctx: ToolContext,
	host: HostClient,
): Promise<string> {
	const startable = startableCloudEnvironments(
		await ctx.api.environment.list.query({
			organizationId: ctx.organizationId,
		}),
	);
	if (input.environment !== undefined) {
		const wanted = input.environment.trim();
		if (startable.some((environment) => environment.id === wanted)) {
			return wanted;
		}
		throw new ToolError(
			`No environment ${wanted} with repositories in this organization`,
			startable.length > 0
				? `Use one of: ${describeEnvironments(startable)}`
				: CREATE_ENVIRONMENT_HINT,
		);
	}
	const repository = await repositoryOf(host, input);
	const matching = environmentsForRepository(startable, repository);
	const [only, ...others] = matching;
	if (!only) {
		throw new ToolError(
			`No cloud environment opens ${repository}`,
			CREATE_ENVIRONMENT_HINT,
		);
	}
	if (others.length > 0) {
		throw new ToolError(
			`Several environments open ${repository}; pass environment`,
			`Use one of: ${describeEnvironments(matching)}`,
		);
	}
	return only.id;
}

const CREATE_ENVIRONMENT_HINT =
	"Create one in Settings → Environments, or with: paradev environments create";

async function repositoryOf(host: HostClient, input: Input): Promise<string> {
	const [workspaces, projects] = await Promise.all([
		host.workspace.list.query(),
		host.project.list.query(),
	]);
	const workspace = workspaces.find((row) => row.id === input.id);
	if (!workspace) {
		throw new ToolError(
			`Workspace not found on host ${input.hostId}: ${input.id}`,
			"A cloud workspace moves to a computer from the desktop app",
		);
	}
	const project = projects.find((row) => row.id === workspace.projectId);
	if (!project?.repoOwner || !project.repoName) {
		throw new ToolError(
			"Moving a workspace needs a GitHub repository",
			"This workspace's project has no GitHub remote",
		);
	}
	return `${project.repoOwner}/${project.repoName}`;
}
