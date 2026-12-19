import { hasPageRef, PAGE_REF_MESSAGE } from "@superset/trpc/page-schema";
import { z } from "zod";
import { defineOperation } from "../../operation";
import { pageRefFields, resolvePageId } from "./inputs";

export const pagesArchive = defineOperation({
	name: "pages_archive",
	cli: ["pages", "archive"],
	title: "Archive page",
	description:
		"Archive a page: hide it from page lists while its link and every version keep working. Undo with pages_unarchive. Only someone who can edit the page may archive it. Address the page by id or slug; exactly one is required.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object(pageRefFields).refine(hasPageRef, PAGE_REF_MESSAGE),
	async run(input, ctx) {
		const id = await resolvePageId(ctx.api, input);
		await ctx.api.page.setArchived.mutate({ id, archived: true });
		return { id, archived: true as const };
	},
	summary: (output) => `Archived page ${output.id}`,
});
