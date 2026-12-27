import {
	hasPageRef,
	PAGE_REF_MESSAGE,
	pageFields,
} from "@superset/trpc/page-schema";
import { z } from "zod";
import { defineOperation } from "../../operation";
import { optionalish, pageRefFields } from "./inputs";

export const pagesDuplicate = defineOperation({
	name: "pages_duplicate",
	cli: ["pages", "duplicate"],
	title: "Duplicate page",
	description:
		"Copy a page into a new private page owned by the caller, and return the copy with its id and URL. Address the source page by id or slug; exactly one is required.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z
		.object({
			...pageRefFields,
			title: optionalish(pageFields.title).describe(
				'Title of the copy. Defaults to "<title> (copy)".',
			),
		})
		.refine(hasPageRef, PAGE_REF_MESSAGE),
	async run(input, ctx) {
		const source = await ctx.api.page.get.query(
			input.id ? { id: input.id } : { slug: input.slug as string },
		);
		return ctx.api.page.duplicate.mutate({
			id: source.id,
			title: input.title ?? `${source.title} (copy)`.slice(0, 200),
		});
	},
	summary: (output) => `Duplicated as ${output.url}`,
});
