import { positional, string } from "@superset/cli-framework";
import { workspacesShareAdd } from "@superset/tools/operations/workspaces/share-add";
import { command } from "../../../../lib/command";
import {
	createCliToolContext,
	runOperation,
} from "../../../../lib/tool-context";
import { cloudWorkspaceId } from "../../cloudWorkspaceId";

export default command({
	description:
		"Share a cloud workspace with organization members or teams. Inside a cloud workspace it defaults to that workspace",
	args: [
		positional("id").desc(
			"Cloud workspace ID (default: the cloud workspace this runs in)",
		),
	],
	options: {
		user: string().variadic().desc("Member email or user id. Repeatable"),
		team: string().variadic().desc("Team id. Repeatable"),
	},
	run: async ({ ctx, args, options }) => {
		return runOperation(
			workspacesShareAdd,
			{
				id: cloudWorkspaceId(args.id as string | undefined),
				users: options.user ?? undefined,
				teams: options.team ?? undefined,
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
	},
});
