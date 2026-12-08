import { z } from "zod";
import { defineOperation } from "../../operation";
import {
	callSessions,
	sessionIdInput,
	workspaceSessionInput,
} from "./host-sessions";

export const sessionsClose = defineOperation({
	name: "sessions_close",
	cli: ["sessions", "close"],
	title: "Close chat session",
	description:
		"Stop a running chat session. Its history stays: sessions_read still reads it, and sessions_resume or sessions_send start it again. Omit hostId for a cloud workspace.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: true,
	},
	input: z.object({
		...workspaceSessionInput,
		sessionId: sessionIdInput,
	}),
	async run(input, ctx) {
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		await callSessions(() =>
			host.sessions.close.mutate({
				workspaceId: input.workspaceId,
				sessionId: input.sessionId,
			}),
		);
		return { sessionId: input.sessionId, closed: true as const };
	},
	summary(_output, input) {
		return `Closed session ${input.sessionId}`;
	},
});
