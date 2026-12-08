import { z } from "zod";
import { defineOperation } from "../../operation";
import {
	callSessions,
	desktopTabNote,
	openSessionTab,
	sessionIdInput,
	workspaceSessionInput,
} from "./host-sessions";

export const sessionsResume = defineOperation({
	name: "sessions_resume",
	cli: ["sessions", "resume"],
	title: "Resume chat session",
	description:
		"Restart a stopped chat session in a workspace. A running session is returned as is. The result's `sessionId` can differ from the one passed when the host resumes into a new session; use the returned id afterwards. Omit hostId for a cloud workspace.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		...workspaceSessionInput,
		sessionId: sessionIdInput,
	}),
	async run(input, ctx) {
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		const result = await callSessions(() =>
			host.sessions.resume.mutate({
				workspaceId: input.workspaceId,
				sessionId: input.sessionId,
			}),
		);
		const openedInDesktop = await openSessionTab(
			host,
			input.workspaceId,
			result.sessionId,
		);
		return { ...result, openedInDesktop };
	},
	summary(output, input) {
		return `Resumed ${output.label} chat session ${output.sessionId} in workspace ${input.workspaceId}${desktopTabNote(output.openedInDesktop)}`;
	},
});
