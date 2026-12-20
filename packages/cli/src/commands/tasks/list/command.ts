import {
	boolean,
	CLIError,
	number,
	string,
	table,
} from "@superset/cli-framework";
import { tasksList } from "@superset/tools/operations/tasks/list";
import type { LinearIssue } from "@superset/tools/operations/tasks/tracker";
import { linearStatusFilterValues } from "@superset/trpc/linear-lookup";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { linearIssueRow } from "../linear";
import { resolveCliTracker, splitLabels, trackerOption } from "../tracker";

type LinearStatus = (typeof linearStatusFilterValues)[number];

function isLinearStatus(value: string): value is LinearStatus {
	return (linearStatusFilterValues as readonly string[]).includes(value);
}

export default command({
	description: "List tasks in the organization",
	options: {
		tracker: trackerOption,
		status: string().desc(
			`Filter by status id; for Linear, one of ${linearStatusFilterValues.join(", ")} (default: active)`,
		),
		team: string().desc("Filter by team key or name"),
		priority: string()
			.enum("urgent", "high", "medium", "low", "none")
			.desc("Filter by priority"),
		assignee: string().desc(
			"Filter by assignee user id (for Linear: Linear user id, email, me or unassigned)",
		),
		assigneeMe: boolean().alias("m").desc("Filter to my tasks"),
		creatorMe: boolean().desc("Filter to tasks I created"),
		search: string().alias("s").desc("Search by title or description"),
		labels: string().desc(
			"Comma-separated labels; a task must have all of them. A label also matches its sub-labels (acme matches acme/web)",
		),
		dueFrom: string().desc("Tasks due on or after this date (YYYY-MM-DD)"),
		dueTo: string().desc("Tasks due on or before this date (YYYY-MM-DD)"),
		sortBy: string()
			.enum("createdAt", "updatedAt", "dueDate", "priority")
			.desc(
				"Sort field (default: createdAt; for Linear without sort options: updatedAt). With --search on Linear, only the fetched issues are sorted",
			),
		sortOrder: string()
			.enum("asc", "desc")
			.desc("Sort direction (default: desc)"),
		limit: number().int().min(1).max(500).default(50).desc("Max results"),
		offset: number().int().min(0).default(0).desc("Skip results"),
	},
	display: (data) => {
		const rows = data as Record<string, unknown>[];
		return rows.some((row) => "project" in row)
			? table(
					rows,
					["slug", "title", "priority", "assignee", "project"],
					["SLUG", "TITLE", "PRIORITY", "ASSIGNEE", "PROJECT"],
				)
			: table(
					rows,
					["slug", "title", "priority", "assignee"],
					["SLUG", "TITLE", "PRIORITY", "ASSIGNEE"],
				);
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: undefined,
			local: undefined,
		});
		const tracker = await resolveCliTracker(tools, options.tracker);
		const linear = tracker === "linear";
		const linearStatus = linear ? (options.status ?? "active") : undefined;
		if (linearStatus !== undefined && !isLinearStatus(linearStatus)) {
			throw new CLIError(
				`Unknown Linear status filter: ${linearStatus}`,
				`Use one of: ${linearStatusFilterValues.join(", ")}`,
			);
		}

		const { data } = await runOperation(
			tasksList,
			{
				tracker,
				statusId: linear ? undefined : (options.status ?? undefined),
				linearStatus,
				team: options.team ?? undefined,
				priority: options.priority,
				assigneeId: options.assignee ?? undefined,
				assigneeMe: options.assigneeMe ?? undefined,
				creatorMe: options.creatorMe ?? undefined,
				search: options.search ?? undefined,
				labels: splitLabels(options.labels),
				dueDateFrom: options.dueFrom ?? undefined,
				dueDateTo: options.dueTo ?? undefined,
				sortBy: options.sortBy,
				sortOrder: options.sortOrder,
				limit: options.limit,
				offset: options.offset,
			},
			tools,
		);

		if (linear) return (data as LinearIssue[]).map(linearIssueRow);
		return (data as Exclude<typeof data, LinearIssue[]>).map((row) => ({
			...row.task,
			assignee: row.assignee?.name ?? "—",
		}));
	},
});
