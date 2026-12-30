import { chatSessionLines } from "@superset/shared/chat-session-text";
import { z } from "zod";
import { defineOperation } from "../../operation";
import {
	callSessions,
	sessionIdInput,
	workspaceSessionInput,
} from "./host-sessions";

export const sessionCursorInput = z.object({
	epoch: z.string().min(1),
	seq: z.number().int().nonnegative(),
});

export const sessionsRead = defineOperation({
	name: "sessions_read",
	cli: ["sessions", "read"],
	title: "Read chat session",
	description:
		"Read the newest structured events of a chat session: user and agent messages, tool calls, reasoning, turn and session status. Returns `{ ok: true, envelopes, nextBefore, pendingRequests }`, or `{ ok: false, reset }` when the journal was reset. Pass `nextBefore` back as `before` to page to older events. `pendingRequests` holds what the agent waits on now, whichever page you read; answer one with sessions_respond. Omit hostId for a cloud workspace.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		...workspaceSessionInput,
		sessionId: sessionIdInput,
		limit: z
			.number()
			.int()
			.min(1)
			.max(500)
			.optional()
			.describe(
				"Maximum number of journal events to return (1-500, default 200).",
			),
		before: sessionCursorInput
			.optional()
			.describe(
				"Return events older than this cursor: the `nextBefore` value of a previous read.",
			),
	}),
	async run(input, ctx) {
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		return callSessions(() =>
			host.sessions.read.query({
				workspaceId: input.workspaceId,
				sessionId: input.sessionId,
				limit: input.limit,
				...(input.before ? { before: input.before } : {}),
			}),
		);
	},
	summary(page, input) {
		if (!page.ok) return `Session ${input.sessionId} reset: ${page.reset}`;
		if (page.envelopes.length === 0)
			return `No events in session ${input.sessionId}`;
		const lines = chatSessionLines(page.envelopes);
		const body =
			lines.length > 0
				? lines.join("\n")
				: `${page.envelopes.length} event(s) in session ${input.sessionId}`;
		return page.nextBefore
			? `${body}\n\nOlder events: --before '${JSON.stringify(page.nextBefore)}'`
			: body;
	},
});
