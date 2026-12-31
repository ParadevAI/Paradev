import { boolean, string } from "@superset/cli-framework";
import { sessionsMove } from "@superset/tools/operations/sessions/move";
import { command } from "../../../lib/command";
import { confirmMove } from "../../../lib/confirm-move";
import { sessionWorkspaceOptions } from "../../../lib/sessions";
import { shellQuote } from "../../../lib/shell-quote";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"Move one chat session, with its history, into another workspace that exists: of any project, on this computer or another of yours. Only the conversation moves: the files stay, nothing is pushed, and the other chats and terminals of the workspace go on. An agent that is working in the chat gets two minutes to end its turn, then stops; a new message in the chat in that time cancels the move. Only a Claude chat on a computer moves, and a cloud workspace cannot take it. Returns once the move is recorded: follow it with workspaces move-status",
	options: {
		...sessionWorkspaceOptions,
		session: string().required().desc("Chat session ID to move"),
		toWorkspace: string()
			.required()
			.desc("ID of the workspace it moves into (see: paradev workspaces list)"),
		toHost: string().desc(
			"Computer that workspace is on (default: the one the chat is on)",
		),
		continue: boolean().desc(
			"The agent goes on with its work in the other workspace, or here when the chat does not move; without it the chat waits for your next message",
		),
		continueWith: string().desc(
			"What is left to do, as a note for the agent that goes on; implies --continue",
		),
		yes: boolean().desc("Move without asking; required without a terminal"),
	},
	run: async ({ ctx, options }) => {
		const continueWith = options.continueWith?.trim() || undefined;
		const continues = Boolean(options.continue || continueWith);
		await confirmMove({
			consequence: `Moving chat session ${options.session} to workspace ${options.toWorkspace} stops its agent${
				continues ? ", which goes on there" : ""
			}. The files of workspace ${options.workspace} stay where they are`,
			yes: options.yes,
			rerun: [
				`paradev sessions move --workspace ${options.workspace} --session ${options.session} --to-workspace ${options.toWorkspace}`,
				...(options.toHost ? [`--to-host ${options.toHost}`] : []),
				...(options.host ? [`--host ${options.host}`] : []),
				...(options.local ? ["--local"] : []),
				...(continueWith
					? [`--continue-with ${shellQuote(continueWith)}`]
					: continues
						? ["--continue"]
						: []),
			].join(" "),
		});
		return runOperation(
			sessionsMove,
			{
				workspaceId: options.workspace,
				sessionId: options.session,
				toWorkspaceId: options.toWorkspace,
				toHostId: options.toHost ?? undefined,
				continue: continues || undefined,
				continueWith,
				confirm: true,
			},
			createCliToolContext(ctx, {
				host: options.host ?? undefined,
				local: options.local ?? undefined,
			}),
		);
	},
});
