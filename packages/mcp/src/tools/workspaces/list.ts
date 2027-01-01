import { lastAgentMessageAt } from "@superset/shared/cloud-workspace-groups";
import { getWorkspaceActivityTime } from "@superset/shared/workspace-activity";
import { defineOperation } from "@superset/tools";
import { workspacesList } from "@superset/tools/operations/workspaces/list";

/** Chat hosts cut large tool results, and the workspace board then gets no rows. */
const DEFAULT_LIMIT = 50;
const DESCRIPTION_LENGTH = 500;

type Workspace = Awaited<ReturnType<typeof workspacesList.run>>[number];

function lastActiveAt(workspace: Workspace): number {
	return "status" in workspace
		? lastAgentMessageAt(workspace)
		: getWorkspaceActivityTime(workspace);
}

function toListedRow(workspace: Workspace) {
	if (!("status" in workspace)) return workspace;
	const { createdBy } = workspace;
	return {
		id: workspace.id,
		name: workspace.name,
		branch: workspace.branch,
		baseBranch: workspace.baseBranch,
		description: workspace.description?.slice(0, DESCRIPTION_LENGTH) ?? null,
		status: workspace.status,
		failureReason: workspace.failureReason,
		failedAt: workspace.failedAt,
		agentStatus: workspace.agentStatus,
		agentStatusAt: workspace.agentStatusAt,
		visibility: workspace.visibility,
		environmentId: workspace.environmentId,
		projectId: workspace.projectId,
		machineSize: workspace.machineSize,
		tags: workspace.tags,
		createdBy: createdBy && { userId: createdBy.userId, name: createdBy.name },
		createdAt: workspace.createdAt,
		updatedAt: workspace.updatedAt,
		deletedAt: workspace.deletedAt,
	};
}

export const mcpWorkspacesList = defineOperation({
	...workspacesList,
	description: `${workspacesList.description} They also cut the description at ${DESCRIPTION_LENGTH} characters; workspaces_get returns all of it. Rows come most recently active first, ${DEFAULT_LIMIT} by default; when there are more, \`total\` says how many.`,
	input: workspacesList.input.extend({
		limit: workspacesList.input.shape.limit.describe(
			`Return at most this many rows, after the filters. Default ${DEFAULT_LIMIT}.`,
		),
	}),
	async run({ limit = DEFAULT_LIMIT, ...filters }, ctx) {
		const workspaces: Workspace[] = await workspacesList.run(filters, ctx);
		const result = workspaces
			.sort((a, b) => lastActiveAt(b) - lastActiveAt(a))
			.slice(0, limit)
			.map(toListedRow);
		if (result.length === workspaces.length) return result;
		return {
			total: workspaces.length,
			note: `These are the ${result.length} most recently active of ${workspaces.length} workspaces. Use search to find another one, or a higher limit if the user needs more.`,
			result,
		};
	},
});
