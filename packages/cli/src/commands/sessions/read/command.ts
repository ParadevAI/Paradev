import { CLIError, number, string } from "@superset/cli-framework";
import {
	sessionCursorInput,
	sessionsRead,
} from "@superset/tools/operations/sessions/read";
import type { z } from "zod";
import { command } from "../../../lib/command";
import { sessionWorkspaceOptions } from "../../../lib/sessions";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

function parseBeforeCursor(
	value: string | undefined,
): z.infer<typeof sessionCursorInput> | undefined {
	if (value === undefined) return undefined;
	let json: unknown;
	try {
		json = JSON.parse(value);
	} catch {
		json = undefined;
	}
	const parsed = sessionCursorInput.safeParse(json);
	if (!parsed.success)
		throw new CLIError(
			"Invalid --before cursor",
			'Pass the nextBefore value from a previous read as JSON, e.g. --before \'{"epoch":"EPOCH","seq":42}\'',
		);
	return parsed.data;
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
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		return runOperation(
			sessionsRead,
			{
				workspaceId: options.workspace,
				sessionId: options.session,
				limit: options.limit ?? undefined,
				before,
			},
			tools,
		);
	},
});
