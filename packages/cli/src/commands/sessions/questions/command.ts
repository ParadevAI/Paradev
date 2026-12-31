import { CLIError, string } from "@superset/cli-framework";
import { readPublicEnv } from "@superset/shared/public-env";
import { command } from "../../../lib/command";
import { resolveHostClient } from "../../../lib/resolve-host-client";

export default command({
	description:
		"List optional questions in the current chat or withdraw one that is no longer needed",
	options: {
		withdraw: string().desc("Question ID to retire without sending an answer"),
	},
	run: async ({ ctx, options }) => {
		const workspaceId = readPublicEnv("WORKSPACE_ID");
		const terminalId = readPublicEnv("TERMINAL_ID");
		if (!workspaceId || !terminalId) {
			throw new CLIError("Run this command inside a Paradev chat");
		}
		const client = await resolveHostClient(ctx, {});
		const data = await client.sessions.questions
			.mutate({
				workspaceId,
				terminalId,
				withdraw: options.withdraw ?? undefined,
			})
			.catch((error: unknown) => {
				if (
					error instanceof Error &&
					/No procedure found on path "?sessions\.questions/.test(error.message)
				) {
					throw new CLIError(
						"Update the Paradev host to manage chat questions",
					);
				}
				throw error;
			});
		return {
			data,
			message: options.withdraw
				? "Question withdrawn"
				: data.questions.map(({ id, title }) => `${id}  ${title}`).join("\n") ||
					"No optional questions",
		};
	},
});
