import { boolean, CLIError, number, string } from "@superset/cli-framework";
import { TRPCClientError } from "@trpc/client";
import { readChatTerminal } from "../../../lib/chat-terminal";
import { command } from "../../../lib/command";
import { resolveWorkspaceTarget } from "../../../lib/host-workspaces";

export default command({
	description:
		"Read a terminal's current screen back as text; for a chat agent, its recent messages",
	options: {
		workspace: string().required().desc("Workspace ID"),
		host: string().desc(
			"Host the workspace lives on, or `cloud` (default: the cloud if your account has cloud workspaces, else this machine)",
		),
		local: boolean().desc("The workspace is on this machine"),
		terminal: string().required().desc("Terminal ID to read"),
		maxLines: number().int().min(1).desc("Cap returned rows from the bottom"),
	},
	run: async ({ ctx, options }) => {
		const organizationId = ctx.config.organizationId;
		if (!organizationId) {
			throw new CLIError("No active organization", "Run: paradev auth login");
		}

		const { target } = await resolveWorkspaceTarget(
			{
				organizationId,
				userJwt: ctx.bearer,
				api: ctx.api,
				host: options.host ?? undefined,
				local: options.local ?? undefined,
			},
			options.workspace,
		);

		const ref = {
			terminalId: options.terminal,
			workspaceId: options.workspace,
		};
		const maxLines = options.maxLines ?? undefined;
		const result = await target.client.terminal.snapshot
			.query({ ...ref, maxLines })
			.catch(async (error: unknown) => {
				if (
					!(error instanceof TRPCClientError) ||
					error.data?.code !== "NOT_FOUND"
				)
					throw error;
				const chat = await readChatTerminal(target.client, ref, maxLines);
				if (!chat) throw error;
				return chat;
			});

		return {
			data: result,
			message: result.text,
		};
	},
});
