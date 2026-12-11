import { positional, string } from "@superset/cli-framework";
import { workspacesShareRemove } from "@superset/tools/operations/workspaces/share-remove";
import { command } from "../../../../lib/command";
import {
	createCliToolContext,
	runOperation,
} from "../../../../lib/tool-context";
import { cloudWorkspaceId } from "../../cloudWorkspaceId";

export default command({
	description:
		"Stop sharing a cloud workspace with members or teams. Inside a cloud workspace it defaults to that workspace",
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
			workspacesShareRemove,
			{
				id: cloudWorkspaceId(args.id as string | undefined),
				users: options.user ?? undefined,
				teams: options.team ?? undefined,
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
	},
});
