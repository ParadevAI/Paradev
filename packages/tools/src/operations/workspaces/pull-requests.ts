import { z } from "zod";
import { defineOperation } from "../../operation";

export const workspacesPullRequests = defineOperation({
	name: "workspaces_pull_requests",
	cli: ["workspaces", "pull-requests"],
	title: "Cloud workspace pull requests",
	description:
		"Pull requests of cloud workspaces: those linked to each one and those on its branch, with repo, number, state, title and url. Pass `id` for one cloud workspace, or omit it for every cloud workspace you can see; `archived: true` lists archived workspaces' instead.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		id: z
			.string()
			.min(1)
			.optional()
			.describe("Cloud workspace UUID; omit for every cloud workspace."),
		archived: z
			.boolean()
			.optional()
			.describe("List archived cloud workspaces' pull requests instead."),
	}),
	async run(input, ctx) {
		const rows = await ctx.api.cloudWorkspace.pullRequests.query({
			organizationId: ctx.organizationId,
			archived: input.archived ?? false,
		});
		return input.id
			? rows.filter((row) => row.cloudWorkspaceId === input.id)
			: rows;
	},
});
