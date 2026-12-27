import { positional } from "@superset/cli-framework";
import { tasksGet } from "@superset/tools/operations/tasks/get";
import type {
	LinearIssueDetail,
	SupersetTask,
} from "@superset/tools/operations/tasks/tracker";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { linearIssueRow } from "../linear";
import { resolveCliTracker, trackerOption } from "../tracker";

export default command({
	description: "Get a task by ID or slug",
	args: [positional("idOrSlug").required().desc("Task ID or slug")],
	options: { tracker: trackerOption },
	run: async ({ ctx, args, options }) => {
		const tools = createCliToolContext(ctx, {
			host: undefined,
			local: undefined,
		});
		const tracker = await resolveCliTracker(tools, options.tracker);
		const { data } = await runOperation(
			tasksGet,
			{ idOrSlug: args.idOrSlug as string, tracker },
			tools,
		);

		if (tracker === "linear") {
			const issue = data as LinearIssueDetail;
			const row = linearIssueRow(issue);
			return {
				data: { ...row, description: issue.description },
				message: [
					`${row.slug}: ${row.title}`,
					`Status:   ${row.status}`,
					`Priority: ${row.priority}`,
					`Branch:   ${row.branch}`,
					`URL:      ${row.url}`,
					issue.description ? `\n${issue.description}` : "",
				]
					.filter(Boolean)
					.join("\n"),
			};
		}

		const task = data as SupersetTask;
		return {
			data: task,
			message: [
				`${task.slug}: ${task.title}`,
				`Priority: ${task.priority ?? "—"}`,
				`Branch:   ${task.branch ?? "—"}`,
				task.description ? `\n${task.description}` : "",
			]
				.filter(Boolean)
				.join("\n"),
		};
	},
});
