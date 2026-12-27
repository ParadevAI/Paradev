import { z } from "zod";
import { defineOperation } from "../../operation";
import { optionalish } from "./inputs";

export const pagesCommentsReply = defineOperation({
	name: "pages_comments_reply",
	cli: ["pages", "comments", "reply"],
	title: "Reply to page comment",
	description:
		"Post a reply into an existing comment thread on a published page. Answer only the threads you were asked to address, and say what you actually changed — the reply is what the person who left the comment reads next. Reply before calling pages_comments_resolve, so closing the thread is not silent.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		threadId: z
			.string()
			.uuid()
			.describe("Thread UUID, from pages_comments_list."),
		body: z.string().min(1).max(10_000).describe("The reply text."),
		agentSessionId: optionalish(z.string().min(1).max(200)).describe(
			"The agent session replying, shown to the reader. Ignored over MCP, which names the session itself.",
		),
	}),
	async run(input, ctx) {
		return ctx.api.pageComment.reply.mutate({
			threadId: input.threadId,
			body: input.body,
			...(input.agentSessionId ? { agentSessionId: input.agentSessionId } : {}),
		});
	},
	summary: (_output, input) => `Replied to ${input.threadId}`,
});
