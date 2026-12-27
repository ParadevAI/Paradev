import { string, table } from "@superset/cli-framework";
import { tasksStatusesList } from "@superset/tools/operations/tasks/statuses-list";
import { command } from "../../../../lib/command";
import {
	createCliToolContext,
	runOperation,
} from "../../../../lib/tool-context";
import { trackerOption } from "../../tracker";

export default command({
	description: "List task statuses in the active organization",
	options: {
		tracker: trackerOption,
		team: string().desc("Linear team key (Linear only)"),
	},
	display: (data) => {
		const rows = data as Record<string, unknown>[];
		return rows.some((row) => "team" in row)
			? table(
					rows,
					["team", "name", "type", "position", "id"],
					["TEAM", "NAME", "TYPE", "POS", "ID"],
				)
			: table(
					rows,
					["name", "type", "position", "id"],
					["NAME", "TYPE", "POS", "ID"],
				);
	},
	run: async ({ ctx, options }) => {
		const { data } = await runOperation(
			tasksStatusesList,
			{
				tracker:
					options.tracker === "superset" || options.tracker === "linear"
						? options.tracker
						: undefined,
				team: options.team ?? undefined,
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
		return data.statuses;
	},
});
