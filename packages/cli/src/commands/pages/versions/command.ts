import { positional, table } from "@superset/cli-framework";
import { pagesVersions } from "@superset/tools/operations/pages/versions";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { pageRefFromArg } from "../pageRef";

export default command({
	description: "List a page's versions, newest first",
	args: [positional("page").required().desc("Page id or slug")],
	run: async ({ ctx, args }) =>
		runOperation(
			pagesVersions,
			pageRefFromArg(args.page as string),
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
	display: (data) =>
		table(
			(data as Record<string, unknown>[]).map((row) => ({
				version: row.version,
				label: row.label,
				size: `${Math.max(1, Math.round((row.sizeBytes as number) / 1024))} KB`,
				published: new Date(row.createdAt as string).toLocaleString(),
			})),
			["version", "label", "size", "published"],
			["V", "LABEL", "SIZE", "PUBLISHED"],
			[4, 32, 10, 24],
		),
});
