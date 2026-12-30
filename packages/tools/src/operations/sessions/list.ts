import { z } from "zod";
import { defineOperation } from "../../operation";
import { callSessions, workspaceSessionInput } from "./host-sessions";

export const sessionsList = defineOperation({
	name: "sessions_list",
	cli: ["sessions", "list"],
	title: "List chat sessions",
	description:
		"List the chat agent sessions in a workspace with their id, agent harness, status, whether they are live, title, `modeId` (the current permission mode; null when the chat is stopped or reports none), and the `pendingRequests` a blocked agent waits on. Answer one with sessions_respond. Use the ids with sessions_read, sessions_send, sessions_resume and sessions_close. Omit hostId for a cloud workspace.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		...workspaceSessionInput,
		limit: z
			.number()
			.int()
			.min(1)
			.max(200)
			.optional()
			.describe("Maximum number of sessions to return (1-200, default 50)."),
	}),
	async run(input, ctx) {
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		return callSessions(() =>
			host.sessions.list.query({
				workspaceId: input.workspaceId,
				limit: input.limit,
			}),
		);
	},
	summary(output, input) {
		return `${output.length} session(s) in workspace ${input.workspaceId}`;
	},
});
