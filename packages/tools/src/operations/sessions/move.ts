import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import {
	continueInput,
	continueRequest,
	END_YOUR_TURN,
} from "../workspaces/move";
import { workspaceSessionInput } from "./host-sessions";

export const sessionsMove = defineOperation({
	name: "sessions_move",
	cli: ["sessions", "move"],
	title: "Move chat session",
	description:
		"Move one chat session, with its history, into another workspace that exists: of any project, on the same computer or on another of the person's computers. Only the conversation moves. The files stay in the workspace that the chat leaves, nothing is pushed, and the other chats and the terminals there go on. Ask the person before you call it, unless they asked for this move themselves, then pass `confirm: true`. Call it at a safe point, then end your turn when you run in that chat: the move waits up to two minutes for the turn to end, then stops it. A new message in the chat in that time cancels the move, and so do subagents that are still at work when it ends. With `continue: true` the agent goes on in the other workspace, or where it is, with the reason, when the chat does not move; put what is left to do in `continueWith`. Without it the chat waits there for the person's next message. Only a Claude chat on a computer moves, and a cloud workspace cannot take it. Returns once the move is recorded; the computer carries it out. Follow it with workspaces_move_status on the workspace that the chat leaves.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: true,
	},
	input: z.object({
		...workspaceSessionInput,
		sessionId: z
			.string()
			.uuid()
			.describe("Paradev chat session id of the chat that moves."),
		toWorkspaceId: z
			.string()
			.uuid()
			.describe(
				"Workspace the chat moves into: one that exists, of any project (see workspaces_list).",
			),
		toHostId: z
			.string()
			.trim()
			.min(1)
			.optional()
			.describe(
				"Host machineId of the computer `toWorkspaceId` is on. Omit it when that is the computer the chat is on.",
			),
		...continueInput,
		confirm: z
			.literal(true)
			.describe("Must be true, after the person agreed to this move."),
	}),
	async run(input, ctx) {
		if (input.toWorkspaceId === input.workspaceId) {
			throw new ToolError("The chat is already in that workspace");
		}
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		const moved = await host.teleport.moveChat
			.mutate({
				workspaceId: input.workspaceId,
				chatSessionId: input.sessionId,
				toWorkspaceId: input.toWorkspaceId,
				...(input.toHostId ? { toHostId: input.toHostId } : {}),
				...continueRequest(input),
			})
			.catch((error: unknown) => {
				if (isMissingProcedureError(error)) {
					throw new ToolError(
						"That host cannot move a chat into another workspace",
						"Update Paradev on that computer",
					);
				}
				throw error;
			});
		return {
			workspaceMoveId: moved.workspaceMoveId,
			sessionId: input.sessionId,
			fromWorkspaceId: input.workspaceId,
			toWorkspaceId: input.toWorkspaceId,
			continues: moved.resumesStopped,
		};
	},
	summary: ({
		workspaceMoveId,
		sessionId,
		fromWorkspaceId,
		toWorkspaceId,
		continues,
	}) =>
		`Moving chat session ${sessionId} to workspace ${toWorkspaceId} (move ${workspaceMoveId}).${
			continues ? END_YOUR_TURN : ""
		} Follow it with: paradev workspaces move-status ${fromWorkspaceId}`,
});
