import {
	findLinearTeam,
	findLinearUserId,
	linearStatusFilterValues,
} from "@superset/trpc/linear-lookup";
import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import {
	type LinearIssue,
	rejectUnsupported,
	resolveTracker,
	taskPriorityValues,
	trackerInput,
	withLookupHint,
} from "./tracker";

const MAX_LINEAR_ISSUES = 500;
const LINEAR_ASSIGNEE_KEYWORDS = ["me", "unassigned"];

const dateBound = z
	.union([z.iso.date(), z.iso.datetime({ offset: true })])
	.transform((value) =>
		/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value,
	);

export const tasksList = defineOperation({
	name: "tasks_list",
	cli: ["tasks", "list"],
	title: "List tasks",
	description:
		"List tasks in the active organization, optionally filtered by status, priority, assignee, labels, due date, or a free-text search. When the organization tracks tasks in Linear this lists its Linear issues. Use this when the user asks 'what tasks are open', 'find tasks about X', or 'what's assigned to me'.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		tracker: trackerInput,
		statusId: z
			.string()
			.uuid()
			.nullish()
			.describe(
				"Paradev only: filter by status ID. Call tasks_statuses_list if you don't have one.",
			),
		linearStatus: z
			.enum(linearStatusFilterValues)
			.nullish()
			.describe("Linear only: status filter. Defaults to 'active'."),
		team: z
			.string()
			.min(1)
			.nullish()
			.describe("Filter by team key or name, e.g. ENG."),
		priority: z
			.enum(taskPriorityValues)
			.nullish()
			.describe("Paradev only: filter by priority."),
		assigneeId: z
			.string()
			.min(1)
			.nullish()
			.describe(
				"Filter by assignee: a Paradev user ID, or for Linear a Linear user id, email, `me` or `unassigned`.",
			),
		assigneeMe: z
			.boolean()
			.nullish()
			.describe("Shorthand for tasks assigned to the calling user."),
		creatorMe: z
			.boolean()
			.nullish()
			.describe("Paradev only: tasks created by the calling user."),
		search: z.string().min(1).nullish().describe("Free-text search on title."),
		labels: z
			.array(z.string().trim().min(1))
			.max(20)
			.nullish()
			.describe(
				"Paradev only: label names. A task must have all of them (case-insensitive). A label also matches its sub-labels: acme matches acme/web.",
			),
		dueDateFrom: dateBound
			.nullish()
			.describe(
				"Paradev only: tasks due on or after this date (YYYY-MM-DD or ISO 8601).",
			),
		dueDateTo: dateBound
			.nullish()
			.describe(
				"Paradev only: tasks due on or before this date (YYYY-MM-DD or ISO 8601).",
			),
		sortBy: z
			.enum(["createdAt", "updatedAt", "dueDate", "priority"])
			.nullish()
			.describe("Paradev only: sort field. Defaults to createdAt."),
		sortOrder: z
			.enum(["asc", "desc"])
			.nullish()
			.describe("Paradev only: sort direction."),
		limit: z
			.number()
			.int()
			.positive()
			.max(500)
			.default(50)
			.describe("Max tasks to return. Default 50, max 500."),
		offset: z
			.number()
			.int()
			.nonnegative()
			.default(0)
			.describe("Pagination offset."),
	}),
	async run(input, ctx) {
		const { tracker, linearStatus, team, ...filters } = input;
		if ((await resolveTracker(ctx.api, tracker)) === "superset") {
			if (linearStatus) {
				throw new ToolError("linearStatus only applies to Linear issues");
			}
			return ctx.api.task.list.query({ ...filters, team });
		}
		if (filters.offset + filters.limit > MAX_LINEAR_ISSUES) {
			throw new ToolError(
				`offset + limit can reach at most ${MAX_LINEAR_ISSUES} Linear issues`,
				"Narrow the search instead",
			);
		}

		rejectUnsupported({
			statusId: filters.statusId,
			priority: filters.priority,
			creatorMe: filters.creatorMe,
			labels: filters.labels,
			dueDateFrom: filters.dueDateFrom,
			dueDateTo: filters.dueDateTo,
			sortBy: filters.sortBy,
			sortOrder: filters.sortOrder,
		});
		const organizationId = ctx.organizationId;
		const assignee = filters.assigneeId ?? undefined;
		const assigneeIsKeyword =
			assignee !== undefined && LINEAR_ASSIGNEE_KEYWORDS.includes(assignee);
		const workspace =
			team || (assignee && !assigneeIsKeyword)
				? await ctx.api.integration.linear.workspace.query({ organizationId })
				: null;
		const issues: LinearIssue[] = [];
		let cursor: string | null = null;
		do {
			const page: { issues: LinearIssue[]; nextCursor: string | null } =
				await ctx.api.integration.linear.issues.query({
					organizationId,
					status: linearStatus ?? "active",
					teamId:
						workspace && team
							? withLookupHint(() => findLinearTeam(workspace, team, "team")).id
							: undefined,
					assignee: filters.assigneeMe
						? "me"
						: assigneeIsKeyword
							? assignee
							: workspace && assignee
								? withLookupHint(() => findLinearUserId(workspace, assignee))
								: undefined,
					search: filters.search ?? undefined,
					cursor,
				});
			issues.push(...page.issues);
			cursor = page.nextCursor;
		} while (cursor && issues.length < filters.offset + filters.limit);
		return issues.slice(filters.offset, filters.offset + filters.limit);
	},
});
