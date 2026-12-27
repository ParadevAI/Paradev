import { number, positional, table } from "@superset/cli-framework";
import { sessionsSearch } from "@superset/tools/operations/sessions/search";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

const CONTROL_CHARS = /\p{Cc}/gu;

/** Control characters shown as escapes, so stored chat text cannot drive the terminal. */
function printable(value: unknown): string {
	return String(value ?? "").replace(
		CONTROL_CHARS,
		(char) => `\\x${char.charCodeAt(0).toString(16).padStart(2, "0")}`,
	);
}

export default command({
	description:
		"Search your chat sessions stored in the cloud (chats on cloud workspaces, and chats moved there)",
	args: [positional("query").required().desc("Words or code names to find")],
	options: {
		limit: number()
			.int()
			.min(1)
			.max(50)
			.desc("Maximum number of conversations to return (1-50)"),
	},
	display: (data) =>
		table(
			((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
				...row,
				title: printable(row.title),
				snippet: printable(row.snippet),
			})),
			["sessionId", "title", "workspaceId", "snippet", "lastActiveAt"],
			["SESSION", "TITLE", "WORKSPACE", "MATCH", "UPDATED"],
		),
	run: async ({ ctx, args, options }) =>
		runOperation(
			sessionsSearch,
			{ query: args.query as string, limit: options.limit ?? undefined },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
