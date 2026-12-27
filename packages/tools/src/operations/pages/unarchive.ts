import { hasPageRef, PAGE_REF_MESSAGE } from "@superset/trpc/page-schema";
import { z } from "zod";
import { defineOperation } from "../../operation";
import { pageRefFields, resolvePageId } from "./inputs";

export const pagesUnarchive = defineOperation({
	name: "pages_unarchive",
	cli: ["pages", "unarchive"],
	title: "Unarchive page",
	description:
		"Put an archived page back in page lists. Address the page by id or slug; exactly one is required.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object(pageRefFields).refine(hasPageRef, PAGE_REF_MESSAGE),
	async run(input, ctx) {
		const id = await resolvePageId(ctx.api, input);
		await ctx.api.page.setArchived.mutate({ id, archived: false });
		return { id, archived: false as const };
	},
	summary: (output) => `Unarchived page ${output.id}`,
});
