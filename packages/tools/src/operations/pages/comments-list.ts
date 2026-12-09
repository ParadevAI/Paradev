import { pageFields } from "@superset/trpc/page-schema";
import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { optionalish, resolvePageId } from "./inputs";

interface Thread {
	id: string;
	resolved: boolean;
}

export const pagesCommentsList = defineOperation({
	name: "pages_comments_list",
	cli: ["pages", "comments", "list"],
	title: "List page comments",
	description:
		'List the comment threads left on a published page, oldest first, with every reply and whether the thread is resolved. Pass `pageId` or `slug` for one page, or neither to sweep every page you can read in the organization (narrow the sweep with `workspaceId`). A thread is anchored either to one element or to the page as a whole. When `anchorKind` is "element", `anchor.path` is a CSS selector path from <body> in the published HTML and `anchorText` is what that element contained when the comment was written; when it is "page", both are null and the comment is about the page rather than any one part of it. Use the returned thread ids with pages_comments_reply and pages_comments_resolve. Only threads a person has handed to an agent are returned, and those are the only ones you can reply to or resolve — a page whose comments nobody handed off comes back empty, which means there is nothing for you to do, not that something went wrong.',
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		pageId: optionalish(pageFields.id).describe(
			"Page UUID. Find it with pages_list or pages_get.",
		),
		slug: optionalish(pageFields.slug).describe(
			"Page slug, instead of pageId.",
		),
		threadId: optionalish(z.string().min(1)).describe(
			"Return only this thread.",
		),
		unresolved: optionalish(z.boolean()).describe(
			"True to return only threads that are still open.",
		),
		workspaceId: optionalish(z.string().uuid()).describe(
			"With no page, only sweep the pages published from this workspace.",
		),
		activatedOnly: optionalish(z.boolean()).describe(
			"True to return only threads handed to an agent. Always on over MCP.",
		),
	}),
	async run(input, ctx) {
		const activatedOnly = input.activatedOnly ? { activatedOnly: true } : {};
		let threads: Thread[];
		if (input.pageId || input.slug) {
			const pageId = await resolvePageId(ctx.api, {
				id: input.pageId,
				slug: input.slug,
			});
			threads = (await ctx.api.pageComment.list.query({
				pageId,
				...activatedOnly,
			})) as Thread[];
		} else {
			threads = (await ctx.api.pageComment.listForOrganization.query({
				...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
				...activatedOnly,
				...(input.unresolved ? { unresolvedOnly: true } : {}),
			})) as Thread[];
		}

		if (input.unresolved) {
			threads = threads.filter((thread) => !thread.resolved);
		}
		if (!input.threadId) return threads;

		const match = threads.filter((thread) => thread.id === input.threadId);
		if (match.length === 0) {
			throw new ToolError(
				`No thread ${input.threadId} found`,
				"List without a thread id to see every thread",
			);
		}
		return match;
	},
});
