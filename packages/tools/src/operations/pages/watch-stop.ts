import { hasPageRef, PAGE_REF_MESSAGE } from "@superset/trpc/page-schema";
import { z } from "zod";
import { defineOperation } from "../../operation";
import { pageRefFields, resolvePageId } from "./inputs";

export const pagesWatchStop = defineOperation({
	name: "pages_watch_stop",
	cli: ["pages", "watch", "stop"],
	title: "Stop watching page",
	description:
		"Stop a host from watching a page for new comments, so they are no longer sent to an agent's terminal. Address the page by id or slug; exactly one is required.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z
		.object({
			hostId: z
				.string()
				.min(1)
				.describe("Host machineId that watches the page."),
			...pageRefFields,
		})
		.refine(hasPageRef, PAGE_REF_MESSAGE),
	async run({ hostId, ...ref }, ctx) {
		const pageId = await resolvePageId(ctx.api, ref);
		const host = await ctx.host(hostId);
		await host.pageWatch.unwatch.mutate({ pageId });
		return { pageId };
	},
});
