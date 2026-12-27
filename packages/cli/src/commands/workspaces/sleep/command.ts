import { positional } from "@superset/cli-framework";
import { workspacesSleep } from "@superset/tools/operations/workspaces/sleep";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { cloudWorkspaceId } from "../cloudWorkspaceId";

export default command({
	description:
		"Put a cloud workspace to sleep: its sandbox stops and costs storage only, and opening it wakes it. Inside a cloud workspace it defaults to that workspace",
	args: [
		positional("id").desc(
			"Cloud workspace ID (default: the cloud workspace this runs in)",
		),
	],
	run: async ({ ctx, args }) =>
		runOperation(
			workspacesSleep,
			{ id: cloudWorkspaceId(args.id as string | undefined) },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
