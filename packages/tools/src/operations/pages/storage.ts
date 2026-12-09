import { MAX_PAGE_STORAGE_KEY_LENGTH } from "@superset/shared/page-storage";
import { hasPageRef, PAGE_REF_MESSAGE } from "@superset/trpc/page-schema";
import { z } from "zod";
import { defineOperation } from "../../operation";
import {
	optionalish,
	pageRefFields,
	resolvePageId,
	storageScopeInput,
} from "./inputs";
import { readStorage, realtimeFor } from "./storage-client";

export const pagesStorage = defineOperation({
	name: "pages_storage",
	cli: ["pages", "storage"],
	title: "Read page storage",
	description:
		"Read what viewers stored on a page through window.superset.storage. Each key holds one slot per person, or one private or shared value when scope is set. Without key, lists every key with its record count and last update. With key, returns every person's slot for that key: name, value, and updatedAt. With scope private, you see only your own value. On a just_me page only the creator can read storage; on an org or everyone page, members of the page's organization can, even when the page is public. Anyone else gets an error. Write with pages_storage_set and pages_storage_remove. Address the page by id or slug; exactly one is required.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z
		.object({
			...pageRefFields,
			key: optionalish(
				z.string().min(1).max(MAX_PAGE_STORAGE_KEY_LENGTH),
			).describe(
				"Storage key to read every person's slot for. Omit to list keys.",
			),
			scope: storageScopeInput,
		})
		.refine(hasPageRef, PAGE_REF_MESSAGE),
	async run({ key, scope, ...ref }, ctx) {
		const pageId = await resolvePageId(ctx.api, ref);
		const realtime = await realtimeFor(ctx);
		return readStorage({
			realtimeUrl: realtime.url,
			jwt: realtime.jwt,
			pageId,
			key,
			scope,
		});
	},
});
