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
	resolveTracker,
	taskPriorityValues,
	trackerInput,
	withLookupHint,
} from "./tracker";

export const tasksCreate = defineOperation({
	name: "tasks_create",
	cli: ["tasks", "create"],
	title: "Create task",
	description:
		"Create a task in the active organization, or a Linear issue when the organization tracks tasks in Linear. Use this when the user describes work they want to track. The task is auto-assigned a default status if statusId is omitted.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		tracker: trackerInput,
		title: z
			.string()
			.min(1)
			.describe(
				"Task title: short and imperative, about 4-5 words. Put the detail in description.",
			),
		description: z.string().nullish().describe("Optional task description."),
		statusId: z
			.string()
			.nullish()
			.describe(
				"Status UUID, or for Linear a status name or id in the team. Omit for the default status.",
			),
		team: z
			.string()
			.min(1)
			.nullish()
			.describe(
				"Team key or name, e.g. ENG. For Linear, needed when the workspace has several teams. Omit for the default team.",
			),
		priority: z
			.enum(taskPriorityValues)
			.default("none")
			.describe("Task priority. Defaults to 'none'."),
		assigneeId: z
			.string()
			.nullish()
			.describe(
				"Assignee: a Paradev user ID, or for Linear a Linear user id or email. Omit for unassigned.",
			),
		estimate: z
			.number()
			.int()
			.positive()
			.nullish()
			.describe("Story-point estimate."),
		dueDate: dueDateInput
			.nullish()
			.describe("Due date, ISO 8601 (YYYY-MM-DD or a full datetime)."),
		labels: z
			.array(z.string())
			.nullish()
			.describe("Paradev only: free-text labels."),
	}),
	async run(input, ctx) {
		const { tracker, team, ...task } = input;
		if ((await resolveTracker(ctx.api, tracker)) === "superset") {
			return ctx.api.task.create.mutate({ ...task, team });
		}

		rejectUnsupported({ labels: task.labels });
		const organizationId = ctx.organizationId;
		const workspace = await ctx.api.integration.linear.workspace.query({
			organizationId,
		});
		const linearTeam = withLookupHint(() =>
			findLinearTeam(workspace, team ?? undefined, "team"),
		);
		const { statusId, assigneeId } = task;
		return ctx.api.integration.linear.createIssue.mutate({
			organizationId,
			teamId: linearTeam.id,
			title: task.title,
			description: task.description ?? undefined,
			priority: task.priority,
			stateId: statusId
				? withLookupHint(() => findLinearStateId(linearTeam, statusId))
				: undefined,
			assigneeId: assigneeId
				? withLookupHint(() => findLinearUserId(workspace, assigneeId))
				: undefined,
			estimate: task.estimate ?? undefined,
			dueDate: task.dueDate ? task.dueDate.slice(0, 10) : undefined,
		});
	},
});
