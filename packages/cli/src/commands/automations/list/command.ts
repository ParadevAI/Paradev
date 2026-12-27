import { boolean, string, table } from "@superset/cli-framework";
import { formatAutomationDate } from "@superset/tools/operations/automations/format";
import { automationsList } from "@superset/tools/operations/automations/list";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "List automations in the organization",
	options: {
		name: string()
			.alias("n")
			.desc("Filter by name (case-insensitive substring match)"),
		group: string().desc("Only automations in this group (case-insensitive)"),
		archived: boolean().desc("List archived automations instead"),
	},
	run: async ({ ctx, options }) => {
		const { data } = await runOperation(
			automationsList,
			{
				name: options.name || undefined,
				group: options.group,
				archived: options.archived,
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
		return data;
	},
	display: (data) =>
		table(
			(data as Record<string, unknown>[]).map((row) => ({
				id: row.id,
				name: row.name,
				group: row.group ?? "—",
				agent: row.agent,
				schedule:
					row.scheduleText ??
					row.rrule ??
					((row.triggerCount as number) > 0
						? "event triggered"
						: "no triggers"),
				enabled: row.enabled ? "yes" : "no",
				nextRun: formatAutomationDate(
					row.nextRunAt as Date | string | null | undefined,
					row.timezone as string | null | undefined,
				),
			})),
			["id", "name", "group", "agent", "schedule", "enabled", "nextRun"],
			["ID", "NAME", "GROUP", "AGENT", "SCHEDULE", "ENABLED", "NEXT RUN"],
		),
});
