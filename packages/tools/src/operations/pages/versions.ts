import { hasPageRef, PAGE_REF_MESSAGE } from "@superset/trpc/page-schema";
import { z } from "zod";
import { defineOperation } from "../../operation";
import { pageRefFields } from "./inputs";

export const pagesVersions = defineOperation({
	name: "pages_versions",
	cli: ["pages", "versions"],
	title: "List page versions",
	description:
		"List a page's version history, newest first, with each version's label, size, and who published it. Every publish creates a new version; nothing is overwritten. Address the page by id or slug; exactly one is required.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object(pageRefFields).refine(hasPageRef, PAGE_REF_MESSAGE),
	async run(input, ctx) {
		return ctx.api.page.versions.query(input);
	},
});
