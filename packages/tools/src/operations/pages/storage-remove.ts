import { MAX_PAGE_STORAGE_KEY_LENGTH } from "@superset/shared/page-storage";
import { hasPageRef, PAGE_REF_MESSAGE } from "@superset/trpc/page-schema";
import { z } from "zod";
import { defineOperation } from "../../operation";
import { pageRefFields, resolvePageId, storageScopeInput } from "./inputs";
import { realtimeFor, writeStorage } from "./storage-client";

export const pagesStorageRemove = defineOperation({
	name: "pages_storage_remove",
	cli: ["pages", "storage-remove"],
	title: "Remove page storage value",
	description:
		"Remove your value under a key on a page's storage. For scope shared, removes the one shared value. Address the page by id or slug; exactly one is required.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		idempotentHint: true,
		openWorldHint: false,
	},
	input: z
		.object({
			...pageRefFields,
			key: z.string().min(1).max(MAX_PAGE_STORAGE_KEY_LENGTH),
			scope: storageScopeInput,
		})
		.refine(hasPageRef, PAGE_REF_MESSAGE),
	async run({ key, scope, ...ref }, ctx) {
		const pageId = await resolvePageId(ctx.api, ref);
		const realtime = await realtimeFor(ctx);
		return writeStorage({
			realtimeUrl: realtime.url,
			jwt: realtime.jwt,
			pageId,
			request: { op: "remove", key, scope: scope ?? "slot" },
		});
	},
});
