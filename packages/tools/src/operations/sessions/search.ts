import { z } from "zod";
import { defineOperation } from "../../operation";

export const sessionsSearch = defineOperation({
	name: "sessions_search",
	cli: ["sessions", "search"],
	title: "Search chat sessions",
	description:
		"Full-text search over your chat sessions stored in the cloud (chats on cloud workspaces, and chats moved there), across workspaces. Returns one row per matching conversation with its `sessionId`, title, `workspaceId`, agent harness, a matching snippet, a relevance score and when it was last active.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		query: z.string().min(1).describe("Words or code names to find."),
		limit: z
			.number()
			.int()
			.min(1)
			.max(50)
			.default(20)
			.describe(
				"Maximum number of conversations to return (1-50, default 20).",
			),
	}),
	async run(input, ctx) {
		const results = await ctx.api.chatHistory.search.query({
			query: input.query,
			limit: input.limit,
		});
		return results.map((row) => ({
			sessionId: row.sessionId,
			title: row.title ?? "",
			workspaceId: row.workspaceId ?? "",
			harness: row.harness ?? "",
			snippet: row.snippet.replace(/\s+/g, " ").trim(),
			score: row.score,
			lastActiveAt: new Date(row.lastActiveAt).toISOString(),
		}));
	},
	summary(output, input) {
		return `${output.length} conversation(s) match "${input.query}"`;
	},
});
