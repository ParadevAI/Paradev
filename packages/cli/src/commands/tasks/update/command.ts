import { CLIError, number, positional, string } from "@superset/cli-framework";
import type { LinearIssue } from "@superset/tools/operations/tasks/tracker";
import { tasksUpdate } from "@superset/tools/operations/tasks/update";
import type { RouterOutputs } from "@superset/trpc";
import { isValid, parseISO } from "date-fns";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { linearIssueRow } from "../linear";
import { resolveCliTracker, splitLabels, trackerOption } from "../tracker";

export default command({
	description: "Update a task",
	args: [positional("idOrSlug").required().desc("Task ID or slug")],
	options: {
		tracker: trackerOption,
		title: string().desc("Task title"),
		description: string().desc("Task description"),
		priority: string()
			.enum("urgent", "high", "medium", "low", "none")
			.desc("Priority"),
		assignee: string().desc(
			"Assignee user ID (for Linear: Linear user id or email)",
		),
		statusId: string().desc("Status ID (for Linear: status name or id)"),
		prUrl: string().desc("Linked PR URL"),
		estimate: number().int().min(1).desc("Story-point estimate"),
		dueDate: string().desc("Due date (ISO 8601)"),
		labels: string().desc("Comma-separated labels"),
	},
	run: async ({ ctx, args, options }) => {
		const idOrSlug = args.idOrSlug as string;
		let dueDate: Date | undefined;
		if (options.dueDate !== undefined) {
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
			tasksUpdate,
			{
				id: idOrSlug,
				tracker,
				title: options.title ?? undefined,
				description: options.description ?? undefined,
				priority: options.priority ?? undefined,
				assigneeId: options.assignee || undefined,
				statusId: options.statusId || undefined,
				prUrl: options.prUrl ?? undefined,
				estimate: options.estimate ?? undefined,
				dueDate: linear
					? options.dueDate?.slice(0, 10) || undefined
					: dueDate?.toISOString(),
				labels: splitLabels(options.labels),
			},
			tools,
		);

		if (linear) {
			const row = linearIssueRow(data as LinearIssue);
			return { data: row, message: `Updated Linear issue ${row.slug}` };
		}
		const { task } = data as RouterOutputs["task"]["update"];
		return {
			data: task,
			message: `Updated task ${task?.slug ?? idOrSlug}`,
		};
	},
});
