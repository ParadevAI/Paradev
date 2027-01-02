import { defineOperation } from "@superset/tools";
import { workspacesPullRequests } from "@superset/tools/operations/workspaces/pull-requests";

export const mcpWorkspacesPullRequests = defineOperation({
	...workspacesPullRequests,
	description: `${workspacesPullRequests.description} Each row has \`checksStatus\`; pass \`id\` to also get the \`checks\` themselves.`,
	async run(input, ctx) {
		const pullRequests = await workspacesPullRequests.run(input, ctx);
		return input.id
			? pullRequests
			: pullRequests.map(({ checks: _checks, ...row }) => row);
	},
});
