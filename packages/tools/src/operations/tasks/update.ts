import {
	findLinearStateId,
	findLinearTeam,
	findLinearUserId,
} from "@superset/trpc/linear-lookup";
import { z } from "zod";
import { defineOperation } from "../../operation";
import {
	dueDateInput,
	rejectUnsupported,
	resolveTask,
	taskPriorityValues,
	trackerInput,
	withLookupHint,
} from "./tracker";

export const tasksUpdate = defineOperation({
	name: "tasks_update",
	cli: ["tasks", "update"],
	title: "Update task",
	description:
		"Update fields on an existing task, or a Linear issue when the organization tracks tasks in Linear. Only the fields you pass are changed. Omitting a field preserves its current value (set null explicitly to clear nullable fields).",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		idempotentHint: true,
		openWorldHint: true,
	},
	input: z.object({
		id: z
			.string()
			.min(1)
			.describe("Task UUID or slug, or a Linear identifier (e.g. ENG-123)."),
		tracker: trackerInput,
		title: z
			.string()
			.min(1)
			.optional()
			.describe("Task title: short and imperative, about 4-5 words."),
		description: z.string().nullish(),
		statusId: z
			.string()
			.optional()
			.describe("Status UUID, or for Linear a status name or id."),
		priority: z.enum(taskPriorityValues).optional(),
		assigneeId: z
			.string()
			.nullish()
			.describe(
				"Assignee: a Paradev user ID, or for Linear a Linear user id or email. Null unassigns.",
			),
		prUrl: z.string().url().nullish().describe("Paradev only."),
		estimate: z.number().int().positive().nullish(),
		dueDate: dueDateInput
			.nullish()
			.describe("Due date, ISO 8601 (YYYY-MM-DD or a full datetime)."),
		labels: z.array(z.string()).nullish().describe("Paradev only."),
	}),
	async run(input, ctx) {
		const { id, tracker, ...changes } = input;
		const resolved = await resolveTask(ctx.api, id, tracker);
		if (resolved.tracker === "superset") {
			return ctx.api.task.update.mutate({ ...changes, id: resolved.task.id });
		}

		rejectUnsupported({
			prUrl: changes.prUrl !== undefined,
			labels: changes.labels !== undefined,
		});
		const organizationId = ctx.organizationId;
		const { statusId, assigneeId } = changes;
		const needsWorkspace = statusId !== undefined || Boolean(assigneeId);
		const [current, workspace] = await Promise.all([
			ctx.api.integration.linear.issue.query({
				organizationId,
				issueId: resolved.issueId,
			}),
			needsWorkspace
				? ctx.api.integration.linear.workspace.query({ organizationId })
				: null,
		]);
		return ctx.api.integration.linear.updateIssue.mutate({
			organizationId,
			issueId: current.id,
			title: changes.title,
			description: changes.description,
			priority: changes.priority,
			stateId:
				workspace && statusId
					? withLookupHint(() =>
							findLinearStateId(
								findLinearTeam(workspace, current.team.key, "team"),
								statusId,
							),
						)
					: undefined,
			assigneeId:
				assigneeId === null
					? null
					: workspace && assigneeId
						? withLookupHint(() => findLinearUserId(workspace, assigneeId))
						: undefined,
			estimate: changes.estimate,
			dueDate:
				changes.dueDate === null
					? null
					: changes.dueDate
						? changes.dueDate.slice(0, 10)
						: undefined,
		});
	},
});
