import { boolean, CLIError, number, positional } from "@superset/cli-framework";
import { readPublicEnv } from "@superset/shared/public-env";
import { withUncappedWait } from "@superset/tools/operations/wait-timeout";
import { workspacesMoveStatus } from "@superset/tools/operations/workspaces/move-status";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"Show where your newest move out of or into a workspace stands: pending, moving, ready, partial (some chats stayed) or failed (the workspace stays where it was)",
	args: [
		positional("id").desc(
			"ID of the workspace that moved, or of the one it moved into (defaults to $SUPERSET_WORKSPACE_ID)",
		),
	],
	options: {
		wait: boolean().desc("Block until the move ends"),
		timeout: number()
			.min(1)
			.default(600)
			.desc("With --wait: seconds before giving up"),
	},
	run: async ({ ctx, args, options, signal }) => {
		const id = (args.id as string | undefined) ?? readPublicEnv("WORKSPACE_ID");
		if (!id) {
			throw new CLIError(
				"No workspace id",
				"Pass an id or run inside a workspace where $SUPERSET_WORKSPACE_ID is set",
			);
		}
		return runOperation(
			withUncappedWait(workspacesMoveStatus),
			{
				id,
				wait: options.wait ?? undefined,
				timeoutSeconds: options.timeout,
			},
			createCliToolContext(
				ctx,
				{ host: undefined, local: undefined },
				{ signal },
			),
		);
	},
});
