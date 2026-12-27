import { z } from "zod";
import { defineOperation } from "../../operation";

export const pagesCommentsResolve = defineOperation({
	name: "pages_comments_resolve",
	cli: ["pages", "comments", "resolve"],
	title: "Resolve page comment",
	description:
		"Mark a comment thread on a published page resolved, or reopen one. Call pages_comments_reply first so the thread records what changed before it closes. Anyone who can read the page may resolve a thread — that is a statement about the page, not about the comment.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		idempotentHint: true,
		openWorldHint: false,
	},
	input: z.object({
		threadId: z
			.string()
			.uuid()
			.describe("Thread UUID, from pages_comments_list."),
		resolved: z
			.boolean()
			.default(true)
			.describe("True to resolve the thread, false to reopen it."),
	}),
	async run(input, ctx) {
		return ctx.api.pageComment.resolve.mutate({
			threadId: input.threadId,
			resolved: input.resolved,
		});
	},
	summary: (_output, input) =>
		`${input.resolved ? "Resolved" : "Reopened"} ${input.threadId}`,
});
