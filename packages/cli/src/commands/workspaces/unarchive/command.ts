import { positional } from "@superset/cli-framework";
import { workspacesUnarchive } from "@superset/tools/operations/workspaces/unarchive";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"Restore an archived cloud workspace. Within 7 days of archiving it keeps its disk; after that it starts fresh from its environment",
	aliases: ["restore"],
	args: [positional("id").required().desc("Cloud workspace ID")],
	run: async ({ ctx, args }) =>
		runOperation(
			workspacesUnarchive,
			{ id: args.id as string },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
