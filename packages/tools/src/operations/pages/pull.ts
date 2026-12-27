import {
	hasPageRef,
	PAGE_REF_MESSAGE,
	pageFields,
} from "@superset/trpc/page-schema";
import { z } from "zod";
import { defineOperation } from "../../operation";
import { optionalish, pageRefFields } from "./inputs";

export const pagesPull = defineOperation({
	name: "pages_pull",
	cli: ["pages", "pull"],
	title: "Get page download URL",
	description:
		"Get a download URL for a published page's HTML, plus that version's metadata. Fetch the returned `downloadUrl` to read the bytes — this tool does not return the document itself. The URL is signed and expires after an hour, or five minutes for a page outside your organization that anyone with the link may read, so fetch it promptly and never store it. Use this when you need to see what a page currently says before editing the source it was published from. Address the page by id or by slug; exactly one is required.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z
		.object({
			...pageRefFields,
			version: optionalish(pageFields.version).describe(
				"A specific version number. Omit for whichever version is currently served.",
			),
		})
		.refine(hasPageRef, PAGE_REF_MESSAGE),
	async run(input, ctx) {
		return ctx.api.page.pull.query(input);
	},
});
