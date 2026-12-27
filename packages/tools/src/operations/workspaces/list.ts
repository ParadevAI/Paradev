import { normalizeWorkspaceTag } from "@superset/shared/workspace-tags";
import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { HOST_HINT, requireCloudUnlessHost } from "./require-cloud";

export const workspacesList = defineOperation({
	name: "workspaces_list",
	cli: ["workspaces", "list"],
	title: "List workspaces",
	description:
		"List workspaces. Without hostId, the organization's cloud workspaces with their status ('provisioning', 'awake', 'asleep', 'failed'; an asleep one wakes when used) — use it to watch one created by workspaces_create reach 'awake'. With hostId, the workspaces on that host (see hosts_list), including the host-served projectName and tags; use this to find a workspace ID for automations_create's v2WorkspaceId. `search` matches name or branch; `project` and `tag` filter a host's workspaces only. `archived` lists archived workspaces instead, which workspaces_unarchive restores. `limit` keeps the first n rows after the filters. Cloud rows leave out the launch prompt.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		hostId: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Host machineId to query (see `hosts_list`). Omit to list cloud workspaces (accounts with cloud workspaces only).",
			),
		project: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Host only: keep workspaces of this project, by name (case-insensitive) or id.",
			),
		search: z
			.string()
			.min(1)
			.optional()
			.describe("Keep workspaces whose name or branch contains this text."),
		tag: z
			.string()
			.optional()
			.describe("Host only: keep workspaces carrying this tag."),
		archived: z
			.boolean()
			.optional()
			.describe(
				"List archived workspaces instead of live ones. On a host, a workspace is deleted after the host's retention setting (1 day by default) and its branch is kept; a session with unsaved work stays archived.",
			),
		limit: z
			.number()
			.int()
			.min(1)
			.optional()
			.describe(
				"Return at most this many rows, after the filters. Default all.",
			),
	}),
	async run(input, ctx) {
		const search = input.search?.toLowerCase();
		const matches = (workspace: { name: string; branch: string }) =>
			!search ||
			workspace.name.toLowerCase().includes(search) ||
			workspace.branch.toLowerCase().includes(search);

		if (!input.hostId) {
			for (const field of ["project", "tag"] as const) {
				if (input[field] !== undefined) {
					throw new ToolError(
						`${field} does not apply to cloud workspaces`,
						HOST_HINT,
					);
				}
			}
			await requireCloudUnlessHost(ctx, input.hostId);
			const workspaces = await ctx.api.cloudWorkspace.list.query({
				organizationId: ctx.organizationId,
				archived: input.archived ?? false,
			});
			return workspaces
				.filter(matches)
				.slice(0, input.limit)
				.map(({ prompt: _prompt, ...workspace }) => workspace);
		}

		// Both sides normalized: `Perf` matches a workspace tagged "perf".
		const tag = normalizeWorkspaceTag(input.tag);
		if (input.tag !== undefined && tag == null) {
			throw new ToolError(
				"Invalid tag",
				"Tags are 1-64 characters after trimming",
			);
		}
		const project = input.project?.toLowerCase();
		const host = await ctx.host(input.hostId);
		const workspaces = input.archived
			? (
					await host.workspace.list.query({
						includeArchived: false,
						includeUserArchived: true,
					})
				).filter((workspace) => workspace.archiveReason === "user")
			: await host.workspace.list.query();
		return workspaces
			.filter(
				(workspace) =>
					!project ||
					workspace.projectId?.toLowerCase() === project ||
					workspace.projectName?.toLowerCase() === project,
			)
			.filter(matches)
			.filter(
				(workspace) => tag == null || (workspace.tags ?? []).includes(tag),
			)
			.slice(0, input.limit);
	},
});
