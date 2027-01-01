import {
	PAGE_LIST_DEFAULT_LIMIT,
	PAGE_LIST_MAX_LIMIT,
	PAGE_LIST_SCOPES,
} from "@superset/trpc/page-schema";
import { z } from "zod";
import { defineOperation } from "../../operation";
import { optionalish } from "./inputs";

export const pagesList = defineOperation({
	name: "pages_list",
	cli: ["pages", "list"],
	title: "List pages",
	description:
		"List published pages in the active organization, newest-created first. A page is one self-contained HTML file published to a shareable URL. Returns only pages the caller may read: everything shared with the organization, plus the caller's own private ones. Use this to find a page's id or slug before calling any other pages_* tool. Ordering is by creation, so republishing a page does not move it. Archived pages are left out unless `archived` is true. Results are paginated: pass `search` to narrow by title, slug or description, and when `nextCursor` comes back non-null pass it as `cursor` to get the next batch.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		workspaceId: optionalish(z.string().uuid()).describe(
			"Only pages published from this workspace. Omit for every page in the organization.",
		),
		search: optionalish(z.string().min(1).max(200)).describe(
			"Only pages whose title, slug or description contains this text, case-insensitive.",
		),
		limit: optionalish(
			z.number().int().min(1).max(PAGE_LIST_MAX_LIMIT),
		).describe(
			`How many pages to return, 1-${PAGE_LIST_MAX_LIMIT} (default ${PAGE_LIST_DEFAULT_LIMIT}).`,
		),
		scope: optionalish(z.enum(PAGE_LIST_SCOPES)).describe(
			"`team` for pages shared with the organization, `mine` for the caller's private ones, `shared` for other people's pages shared with the caller or their team, `all` for every page the caller may read (default).",
		),
		archived: optionalish(z.boolean()).describe(
			"True to list archived pages instead of active ones.",
		),
		cursor: optionalish(z.string().max(256)).describe(
			"The `nextCursor` string from a previous call, passed back unchanged, to fetch the next batch. Omit for the first batch. Treat it as opaque.",
		),
	}),
	async run(input, ctx) {
		return ctx.api.page.listPaginated.query({
			...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
			...(input.search ? { search: input.search } : {}),
			...(input.scope ? { scope: input.scope } : {}),
			...(input.archived ? { archived: true } : {}),
			...(input.limit ? { limit: input.limit } : {}),
			...(input.cursor ? { cursor: input.cursor } : {}),
		});
	},
});
