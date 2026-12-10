import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";

export const environmentsRepos = defineOperation({
	name: "environments_repos",
	cli: ["environments", "repos"],
	title: "List connectable repositories",
	description:
		"List the GitHub repositories the organization's GitHub App can see, as owner/name with default branch and visibility. These are the names environments_create accepts in `repos`.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({}),
	async run(_input, ctx) {
		const repositories =
			await ctx.api.integration.github.listRepositories.query({
				organizationId: ctx.organizationId,
			});
		if (repositories.length === 0) {
			throw new ToolError(
				"No repositories connected to this organization",
				"Run: paradev integrations github connect",
			);
		}
		return repositories
			.map((repo) => ({
				fullName: repo.fullName,
				defaultBranch: repo.defaultBranch,
				visibility: repo.isPrivate ? "private" : "public",
			}))
			.sort((a, b) => a.fullName.localeCompare(b.fullName));
	},
});
