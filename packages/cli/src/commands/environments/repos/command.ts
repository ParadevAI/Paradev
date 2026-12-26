import { table } from "@superset/cli-framework";
import { environmentsRepos } from "@superset/tools/operations/environments/repos";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	sandbox: false,
	description:
		"List the repositories the organization's GitHub App can see; these are what --repo accepts",
	display: (data) =>
		table(
			(data ?? []) as Record<string, unknown>[],
			["fullName", "defaultBranch", "visibility"],
			["REPOSITORY", "DEFAULT BRANCH", "VISIBILITY"],
			[48, 16, 10],
		),
	run: async ({ ctx }) =>
		runOperation(
			environmentsRepos,
			{},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
