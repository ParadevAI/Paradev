import { hasPageRef, PAGE_REF_MESSAGE } from "@superset/trpc/page-schema";
import { z } from "zod";
import { defineOperation } from "../../operation";
import { pageRefFields, resolvePageId } from "./inputs";

export const pagesDelete = defineOperation({
	name: "pages_delete",
	cli: ["pages", "delete"],
	title: "Delete page",
	description:
		"Permanently delete a page, every version of it, its comments and its stored data. Its link stops working and this cannot be undone; to only hide a page from lists, use pages_archive. Only the page's owner may delete it. Address the page by id or slug; exactly one is required.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: false,
	},
	input: z.object(pageRefFields).refine(hasPageRef, PAGE_REF_MESSAGE),
	async run(input, ctx) {
		const id = await resolvePageId(ctx.api, input);
		await ctx.api.page.delete.mutate({ id });
		return { id };
	},
	summary: (output) => `Deleted page ${output.id}`,
});
