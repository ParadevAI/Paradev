import { z } from "zod";
import { defineOperation } from "../../operation";
import { resolveTask, trackerInput } from "./tracker";

export const tasksGet = defineOperation({
	name: "tasks_get",
	cli: ["tasks", "get"],
	title: "Get task",
	description:
		"Fetch one task by UUID or slug, or a Linear issue by identifier (e.g. ENG-123) when the organization tracks tasks in Linear. Use this when you have a task ID or slug from a list call or the user.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		idOrSlug: z
			.string()
			.min(1)
			.describe(
				"Task UUID or slug (e.g. SUPER-172), or a Linear identifier (e.g. ENG-123).",
			),
		tracker: trackerInput,
	}),
	async run(input, ctx) {
		const resolved = await resolveTask(ctx.api, input.idOrSlug, input.tracker);
		if (resolved.tracker === "superset") return resolved.task;
		return ctx.api.integration.linear.issue.query({
			organizationId: ctx.organizationId,
			issueId: resolved.issueId,
		});
	},
});
