import { boolean, string } from "@superset/cli-framework";
import type { AutomationListInclude } from "@superset/shared/automation-list";
import { automationsList } from "@superset/tools/operations/automations/list";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { formatListRows, splitIncludes } from "./formatListRows";

export default command({
	description: "List automations in the organization",
	options: {
		name: string()
			.alias("n")
			.desc("Filter by name (case-insensitive substring match)"),
		group: string().desc("Only automations in this group (case-insensitive)"),
		archived: boolean().desc("List archived automations instead"),
		include: string()
			.variadic()
			.desc(
				"Add fields to each row: prompt, triggers. Comma-separated or repeatable, e.g. --include prompt,triggers",
			),
	},
	run: async ({ ctx, options }) => {
		const include = splitIncludes(options.include);
		const { data } = await runOperation(
			automationsList,
			{
				name: options.name || undefined,
				group: options.group,
				archived: options.archived,
				include:
					include.length > 0 ? (include as AutomationListInclude[]) : undefined,
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
		return data;
	},
	display: (data) => formatListRows(data as Record<string, unknown>[]),
});
