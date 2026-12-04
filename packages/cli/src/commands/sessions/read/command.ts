import { CLIError, number, string } from "@superset/cli-framework";
import { chatSessionLines } from "@superset/shared/chat-session-text";
import { z } from "zod";
import { command } from "../../../lib/command";
import {
	resolveSessionWorkspace,
	type SessionPageResult,
	sessionWorkspaceOptions,
} from "../../../lib/sessions";

const beforeCursorSchema = z.object({
	epoch: z.string().min(1),
	seq: z.number().int().nonnegative(),
});

function parseBeforeCursor(
	value: string | undefined,
): z.infer<typeof beforeCursorSchema> | undefined {
	if (value === undefined) return undefined;
	let json: unknown;
	try {
		json = JSON.parse(value);
	} catch {
		json = undefined;
	}
	const parsed = beforeCursorSchema.safeParse(json);
	if (!parsed.success)
		throw new CLIError(
			"Invalid --before cursor",
			'Pass the nextBefore value from a previous read as JSON, e.g. --before \'{"epoch":"EPOCH","seq":42}\'',
		);
	return parsed.data;
}

function formatReadMessage(sessionId: string, page: SessionPageResult): string {
	if (!page.ok) {
		return `Session ${sessionId} reset: ${page.reset}`;
	}
	if (page.envelopes.length === 0) {
		return `No events in session ${sessionId}`;
	}
	const lines = chatSessionLines(page.envelopes);
	const body =
		lines.length > 0
			? lines.join("\n")
			: `${page.envelopes.length} event(s) in session ${sessionId}`;
	return page.nextBefore
		? `${body}\n\nOlder events: --before '${JSON.stringify(page.nextBefore)}'`
		: body;
}

export default command({
	description: "Read structured events from a chat session",
	options: {
		...sessionWorkspaceOptions,
		session: string().required().desc("Chat session ID to read"),
		limit: number()
			.int()
			.min(1)
			.max(500)
			.desc("Maximum number of journal events to return (1-500)"),
		before: string().desc(
			"Return events older than this cursor: the JSON nextBefore value from a previous read",
		),
	},
	run: async ({ ctx, options }) => {
		const before = parseBeforeCursor(options.before ?? undefined);
		const { sessions } = await resolveSessionWorkspace(ctx, options);

		const result = await sessions.read.query({
			workspaceId: options.workspace,
			sessionId: options.session,
			limit: options.limit,
			...(before ? { before } : {}),
		});

		return {
			data: result,
			message: formatReadMessage(options.session, result),
		};
	},
});
