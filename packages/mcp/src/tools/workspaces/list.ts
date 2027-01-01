import { lastAgentMessageAt } from "@superset/shared/cloud-workspace-groups";
import { getWorkspaceActivityTime } from "@superset/shared/workspace-activity";
import { defineOperation } from "@superset/tools";
import { workspacesList } from "@superset/tools/operations/workspaces/list";
import { z } from "zod";
import type { McpToolContext } from "../../tool-context";

/** Chat hosts cut large tool results, and the workspace board then gets no rows. */
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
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
	description: `List workspaces, most recently active first. Without hostId, the cloud workspaces the user created, with their status ('provisioning', 'awake', 'asleep', 'failed'; an asleep one wakes when used) — use it to watch one created by workspaces_create reach 'awake'. Pass scope "all" for every cloud workspace in the organization that the user can see. With hostId, the workspaces on that host (see hosts_list), including the host-served projectName and tags; use this to find a workspace ID for automations_create's v2WorkspaceId. \`search\` matches name or branch; \`project\` and \`tag\` filter a host's workspaces only. \`archived\` lists archived workspaces instead, which workspaces_unarchive restores. When rows are left out, \`note\` says how to get them. Cloud rows leave out the launch prompt. Their description is cut at ${DESCRIPTION_LENGTH} characters; workspaces_get returns the whole description.`,
	input: workspacesList.input.extend({
		scope: z
			.enum(["mine", "all"])
			.optional()
			.describe(
				"`mine` for the workspaces the user created (default for cloud workspaces), `all` for every one the user can see (default with hostId).",
			),
		limit: workspacesList.input.shape.limit.describe(
			`Return at most this many rows, after the filters. Default ${DEFAULT_LIMIT}, and never more than ${MAX_LIMIT}.`,
		),
		offset: z
			.number()
			.int()
			.min(0)
			.optional()
			.describe("Skip this many rows, to get the ones after an earlier call."),
	}),
	async run(
		{ scope, limit = DEFAULT_LIMIT, offset = 0, ...filters },
		ctx: McpToolContext,
	) {
		const visible: Workspace[] = await workspacesList.run(filters, ctx);
		const listedScope = scope ?? (filters.hostId ? "all" : "mine");
		const inScope =
			listedScope === "mine"
				? visible.filter(
						(workspace) => workspace.createdByUserId === ctx.userId,
					)
				: visible;
		const end = offset + Math.min(limit, MAX_LIMIT);
		const result = inScope
			.sort((a, b) => lastActiveAt(b) - lastActiveAt(a))
			.slice(offset, end)
			.map(toListedRow);
		if (result.length === visible.length) return result;

		const total = inScope.length;
		const notCreatedByUser = visible.length - total;
		const note = [
			`${result.length} of ${total} workspaces.`,
			end < total &&
				`Pass offset ${end} for the next ones, or search by name or branch.`,
			notCreatedByUser > 0 &&
				`This leaves out ${notCreatedByUser} that the user did not create; scope "all" includes them.`,
		]
			.filter(Boolean)
			.join(" ");
		return { total, note, result };
	},
});
