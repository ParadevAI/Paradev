import { hasPageRef, PAGE_REF_MESSAGE } from "@superset/trpc/page-schema";
import { z } from "zod";
import { defineOperation } from "../../operation";
import { pageRefFields } from "./inputs";

export const pagesGet = defineOperation({
	name: "pages_get",
	cli: ["pages", "get"],
	title: "Get page",
	description:
		"Show one published page's metadata: title, description, visibility, public URL, and which version is currently served. Does NOT return the page's HTML — use pages_pull for that. Address the page by id or by slug; exactly one is required.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object(pageRefFields).refine(hasPageRef, PAGE_REF_MESSAGE),
	async run(input, ctx) {
		return ctx.api.page.get.query(input);
	},
});
