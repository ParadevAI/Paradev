import { MAX_PAGE_STORAGE_KEY_LENGTH } from "@superset/shared/page-storage";
import { hasPageRef, PAGE_REF_MESSAGE } from "@superset/trpc/page-schema";
import { z } from "zod";
import { defineOperation } from "../../operation";
import { pageRefFields, resolvePageId, storageScopeInput } from "./inputs";
import { realtimeFor, writeStorage } from "./storage-client";

export const pagesStorageSet = defineOperation({
	name: "pages_storage_set",
	cli: ["pages", "storage-set"],
	title: "Set page storage value",
	description:
		"Store a JSON value on a page through window.superset.storage, as you. Use scope shared for data the page renders for everyone, like a dashboard an automation refreshes. Values are at most 64 KiB and a page holds at most 20 MiB. Address the page by id or slug; exactly one is required.",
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
			value: z
				.unknown()
				.refine((value) => value !== undefined, {
					message: "value is required; pass null to store null",
				})
				.describe("Any JSON value. Required; null stores null."),
			scope: storageScopeInput,
		})
		.refine(hasPageRef, PAGE_REF_MESSAGE),
	async run({ key, value, scope, ...ref }, ctx) {
		const pageId = await resolvePageId(ctx.api, ref);
		const realtime = await realtimeFor(ctx);
		return writeStorage({
			realtimeUrl: realtime.url,
			jwt: realtime.jwt,
			pageId,
			request: { op: "set", key, value, scope: scope ?? "slot" },
		});
	},
});
