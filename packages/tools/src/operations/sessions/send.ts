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
		"Send a follow-up prompt to a chat session, resuming it first if it is stopped. The prompt is queued when the agent is mid-turn (`queued: true`). Returns the prompt's `itemId` and the `sessionId` it went to, which differs from the one passed when a stopped session resumed into a new one. Read the reply with sessions_read. Omit hostId for a cloud workspace.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		...workspaceSessionInput,
		sessionId: sessionIdInput,
		prompt: z.string().describe("Prompt to send to the chat session."),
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
			}),
		);
		return { ...result, sessionId: resumed.sessionId };
	},
	summary(output, input) {
		const resumedNote =
			output.sessionId === input.sessionId
				? ""
				: ` (resumed ${input.sessionId} as ${output.sessionId})`;
		return output.queued
			? `Queued prompt ${output.itemId} for session ${output.sessionId}${resumedNote}`
			: `Sent prompt ${output.itemId} to session ${output.sessionId}${resumedNote}`;
	},
});
