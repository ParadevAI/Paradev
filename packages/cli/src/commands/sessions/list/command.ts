import { number, table } from "@superset/cli-framework";
import { sessionsList } from "@superset/tools/operations/sessions/list";
import { command } from "../../../lib/command";
import { sessionWorkspaceOptions } from "../../../lib/sessions";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "List chat sessions in a workspace",
	options: {
		...sessionWorkspaceOptions,
		limit: number()
			.int()
			.min(1)
			.max(200)
			.desc("Maximum number of sessions to return (1-200)"),
	},
	display: (data) =>
		table(
			(data ?? []) as unknown as Record<string, unknown>[],
			["sessionId", "harness", "status", "live", "title"],
			["SESSION", "HARNESS", "STATUS", "LIVE", "TITLE"],
		),
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		return runOperation(
			sessionsList,
			{ workspaceId: options.workspace, limit: options.limit ?? undefined },
			tools,
		);
	},
});
