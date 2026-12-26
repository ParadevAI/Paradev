import { CLIError, number, string } from "@superset/cli-framework";
import { tasksCreate } from "@superset/tools/operations/tasks/create";
import type { LinearIssue } from "@superset/tools/operations/tasks/tracker";
import type { RouterOutputs } from "@superset/trpc";
import { isValid, parseISO } from "date-fns";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { linearIssueRow } from "../linear";
import { resolveCliTracker, splitLabels, trackerOption } from "../tracker";

export default command({
	description: "Create a task",
	options: {
		tracker: trackerOption,
		title: string()
			.required()
			.desc("Task title (short and imperative, about 4-5 words)"),
		description: string().desc("Task description"),
		priority: string()
			.enum("urgent", "high", "medium", "low", "none")
			.desc("Priority"),
		assignee: string().desc(
			"Assignee user ID (for Linear: Linear user id or email)",
		),
		statusId: string().desc("Status ID (for Linear: status name or id)"),
		team: string().desc(
			"Team key or name (for Linear: needed when you have several teams)",
		),
		estimate: number().int().min(1).desc("Story-point estimate"),
		dueDate: string().desc("Due date (ISO 8601)"),
		labels: string().desc("Comma-separated labels"),
	},
	run: async ({ ctx, options }) => {
		let dueDate: Date | undefined;
		if (options.dueDate) {
			const parsed = parseISO(options.dueDate);
			if (!isValid(parsed)) {
				throw new CLIError(
					`--due-date: invalid ISO 8601 date "${options.dueDate}"`,
				);
			}
			dueDate = parsed;
		}

		const tools = createCliToolContext(ctx, {
			host: undefined,
			local: undefined,
		});
		const tracker = await resolveCliTracker(tools, options.tracker);
		const linear = tracker === "linear";
		const { data } = await runOperation(
			tasksCreate,
			{
				tracker,
				title: options.title,
				team: options.team ?? undefined,
				description: options.description ?? undefined,
				priority: options.priority,
				assigneeId: options.assignee ?? undefined,
				statusId: options.statusId ?? undefined,
				estimate: options.estimate ?? undefined,
				dueDate: linear
					? options.dueDate?.slice(0, 10)
					: dueDate?.toISOString(),
				labels: splitLabels(options.labels),
			},
			tools,
		);

		if (linear) {
			const row = linearIssueRow(data as LinearIssue);
			return {
				data: row,
				message: `Created Linear issue ${row.slug}: ${row.title}\n${row.url}`,
			};
		}
		const { task } = data as RouterOutputs["task"]["create"];
		return {
			data: task,
			message: `Created task ${task?.slug}: ${task?.title}`,
		};
	},
});
