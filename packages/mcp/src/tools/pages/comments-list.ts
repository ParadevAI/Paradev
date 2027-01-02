import { type AnyOperation, defineOperation } from "@superset/tools";
import { pagesCommentsList } from "@superset/tools/operations/pages/comments-list";

export const mcpPagesCommentsList: AnyOperation = defineOperation({
	...pagesCommentsList,
	description: `${pagesCommentsList.description} With no page, the newest thread comes first instead.`,
	async run(input, ctx) {
		const threads = await pagesCommentsList.run(input, ctx);
		return input.pageId || input.slug ? threads : threads.reverse();
	},
});
