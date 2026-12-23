import { boolean, positional, table } from "@superset/cli-framework";
import { readPublicEnv } from "@superset/shared/public-env";
import { workspacesPullRequests } from "@superset/tools/operations/workspaces/pull-requests";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"List the pull requests of cloud workspaces: those linked to each one, and those on its branch. Inside a cloud workspace it defaults to that workspace; pass --all for every cloud workspace you can see. Outside one it lists them all",
	aliases: ["prs"],
	args: [
		positional("id").desc(
			"Cloud workspace ID (default: the cloud workspace this runs in)",
		),
	],
	options: {
		all: boolean().desc("Every cloud workspace you can see"),
		archived: boolean().desc(
			"Archived cloud workspaces instead; implies --all unless an id is given",
		),
	},
	display: (data) =>
		table(
			data as Record<string, unknown>[],
			["cloudWorkspaceId", "repoFullName", "number", "state", "title", "url"],
			["WORKSPACE", "REPO", "PR", "STATE", "TITLE", "URL"],
		),
	run: async ({ ctx, args, options }) => {
		const id =
			(args.id as string | undefined) ??
			(options.all || options.archived
				? undefined
				: readPublicEnv("SANDBOX_WORKSPACE_ID"));
		const { data } = await runOperation(
			workspacesPullRequests,
			{ id, archived: options.archived ?? undefined },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
		return data;
	},
});
