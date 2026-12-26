import { positional } from "@superset/cli-framework";
import { workspacesRestart } from "@superset/tools/operations/workspaces/restart";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"Restart a cloud workspace: end every terminal and agent on it so they start again with the current agent sign-ins",
	args: [positional("id").required().desc("Cloud workspace ID")],
	run: async ({ ctx, args }) =>
		runOperation(
			workspacesRestart,
			{ id: args.id as string },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
