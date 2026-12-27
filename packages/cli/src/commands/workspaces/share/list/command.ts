import { positional } from "@superset/cli-framework";
import { workspacesShareList } from "@superset/tools/operations/workspaces/share-list";
import { command } from "../../../../lib/command";
import {
	createCliToolContext,
	runOperation,
} from "../../../../lib/tool-context";
import { cloudWorkspaceId } from "../../cloudWorkspaceId";

export default command({
	description:
		"Show who a cloud workspace is shared with, and its visibility. Inside a cloud workspace it defaults to that workspace",
	args: [
		positional("id").desc(
			"Cloud workspace ID (default: the cloud workspace this runs in)",
		),
	],
	run: async ({ ctx, args }) => {
		return runOperation(
			workspacesShareList,
			{ id: cloudWorkspaceId(args.id as string | undefined) },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
	},
});
