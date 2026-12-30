import { number, table } from "@superset/cli-framework";
import { visibleLine } from "@superset/shared/chat-session-text";
import { sessionsList } from "@superset/tools/operations/sessions/list";
import { pendingRequestsText } from "@superset/tools/operations/sessions/pending-requests";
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
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		const { data } = await runOperation(
			sessionsList,
			{ workspaceId: options.workspace, limit: options.limit ?? undefined },
			tools,
		);
		return {
			data,
			message: [
				table(
					data.map((session) => ({
						...session,
						modeId: session.modeId && visibleLine(session.modeId),
						title: session.title && visibleLine(session.title),
					})),
					["sessionId", "harness", "status", "modeId", "live", "title"],
					["SESSION", "HARNESS", "STATUS", "MODE", "LIVE", "TITLE"],
				),
				...data.map(({ sessionId, pendingRequests }) =>
					pendingRequestsText(pendingRequests, {
						workspaceId: options.workspace,
						sessionId,
						host: options.host ?? undefined,
						local: options.local ?? undefined,
					}),
				),
			]
				.filter(Boolean)
				.join("\n\n"),
		};
	},
});
