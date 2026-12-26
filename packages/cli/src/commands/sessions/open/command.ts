import { boolean, CLIError, string } from "@superset/cli-framework";
import { callSessions } from "@superset/tools/operations/sessions/host-sessions";
import { command } from "../../../lib/command";
import { desktopWorkspaceLink, openUrl } from "../../../lib/open-url";
import { sessionWorkspaceOptions } from "../../../lib/sessions";
import { createCliToolContext } from "../../../lib/tool-context";

export default command({
	description: "Open a chat session in the Paradev desktop app",
	options: {
		...sessionWorkspaceOptions,
		session: string().required().desc("Chat session ID to open"),
		print: boolean().desc(
			"Print the deep link URL instead of opening the desktop app",
		),
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		const { workspace, target } = await tools.workspaceTarget(
			options.workspace,
		);

		const found = await callSessions(() =>
			target.client.sessions.get.query({
				workspaceId: options.workspace,
				sessionId: options.session,
			}),
		);

		if (!found.session) {
			throw new CLIError(
				`Session not found in workspace ${options.workspace}: ${options.session}`,
				"Run `paradev sessions list` to see chat sessions in this workspace",
			);
		}

		const url = desktopWorkspaceLink(workspace.id, {
			sessionId: found.session.sessionId,
		});

		if (!options.print) {
			try {
				await openUrl(url);
			} catch (err) {
				throw new CLIError(
					"Failed to open desktop app",
					err instanceof Error ? err.message : String(err),
				);
			}
		}

		return {
			data: {
				workspaceId: workspace.id,
				sessionId: found.session.sessionId,
				url,
			},
			message: options.print
				? url
				: `Opening session ${found.session.sessionId} in Paradev desktop`,
		};
	},
});
