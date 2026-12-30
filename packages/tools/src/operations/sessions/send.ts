import { visibleLine } from "@superset/shared/chat-session-text";
import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import {
	callSessions,
	sessionIdInput,
	workspaceSessionInput,
} from "./host-sessions";

export const sessionsSend = defineOperation({
	name: "sessions_send",
	cli: ["sessions", "send"],
	title: "Send to chat session",
	description:
		"Send a follow-up prompt to a chat session, resuming it first if it is stopped. When the agent is mid-turn, `mode` `queue` (the default) holds the prompt until the turn ends (`queued: true`), and `steer` sends it at the running turn (`steered: true`): an agent that supports steering takes it into the turn, and for one that does not the turn is interrupted and the prompt runs next. A prompt that a steering agent declines waits in the queue. While the agent waits for an answer, a prompt that answers its one pending question answers it (`answered`), `steer` cancels what blocks the agent and sends the prompt (`cancelledRequestIds`), and any other prompt fails and names the requests; answer those with sessions_respond. Returns the prompt's `itemId` and the `sessionId` it went to, which differs from the one passed when a stopped session resumed into a new one. Read the reply with sessions_read. Omit hostId for a cloud workspace.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		...workspaceSessionInput,
		sessionId: sessionIdInput,
		prompt: z.string().describe("Prompt to send to the chat session."),
		mode: z
			.enum(["queue", "steer"])
			.optional()
			.describe(
				"What to do when the agent is mid-turn: `queue` (default) waits for the turn to end, `steer` delivers the prompt now.",
			),
	}),
	async run(input, ctx) {
		if (!input.prompt.trim()) {
			throw new ToolError(
				"Missing prompt",
				"Pass a non-empty prompt to send to the chat session",
			);
		}
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		const resumed = await callSessions(() =>
			host.sessions.resume.mutate({
				workspaceId: input.workspaceId,
				sessionId: input.sessionId,
			}),
		);
		const result = await callSessions(() =>
			host.sessions.send.mutate({
				workspaceId: input.workspaceId,
				sessionId: resumed.sessionId,
				prompt: input.prompt,
				handleRequests: true,
				...(input.mode ? { mode: input.mode } : {}),
			}),
		);
		return { ...result, sessionId: resumed.sessionId };
	},
	summary(output, input) {
		const resumedNote =
			output.sessionId === input.sessionId
				? ""
				: ` (resumed ${input.sessionId} as ${output.sessionId})`;
		if (output.answered)
			return `Answered the pending question in session ${output.sessionId}: "${visibleLine(output.answered.title)}" -> ${output.answered.answer}${resumedNote}`;
		const cancelled = output.cancelledRequestIds
			? `, after cancelling request ${visibleLine(output.cancelledRequestIds.join(", "))}`
			: "";
		if (output.steered)
			return `Steered session ${output.sessionId} with prompt ${output.itemId}${cancelled}${resumedNote}`;
		return output.queued
			? `Queued prompt ${output.itemId} for session ${output.sessionId}${resumedNote}`
			: `Sent prompt ${output.itemId} to session ${output.sessionId}${cancelled}${resumedNote}`;
	},
});
