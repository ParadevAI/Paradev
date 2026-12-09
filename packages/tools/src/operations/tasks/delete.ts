import { z } from "zod";
import { defineOperation } from "../../operation";
import { resolveTask, trackerInput } from "./tracker";

export const tasksDelete = defineOperation({
	name: "tasks_delete",
	cli: ["tasks", "delete"],
	title: "Delete task",
	description:
		"Delete a task (soft delete — the row is tombstoned, not purged). A Linear issue is archived when the organization tracks tasks in Linear.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: true,
	},
	input: z.object({
		id: z
			.string()
			.min(1)
			.describe("Task UUID or slug, or a Linear identifier (e.g. ENG-123)."),
		tracker: trackerInput,
	}),
	async run(input, ctx) {
		const resolved = await resolveTask(ctx.api, input.id, input.tracker);
		if (resolved.tracker === "superset") {
			return ctx.api.task.delete.mutate(resolved.task.id);
		}
		await ctx.api.integration.linear.archiveIssue.mutate({
			organizationId: ctx.organizationId,
			issueId: resolved.issueId,
		});
		return { archived: resolved.issueId };
	},
});
