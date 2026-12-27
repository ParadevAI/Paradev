import { findLinearTeam } from "@superset/trpc/linear-lookup";
import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { resolveTracker, trackerInput, withLookupHint } from "./tracker";

export const tasksStatusesList = defineOperation({
	name: "tasks_statuses_list",
	cli: ["tasks", "statuses", "list"],
	title: "List task statuses",
	description:
		"List the available task statuses in the active organization, or each Linear team's statuses when the organization tracks tasks in Linear. Use this to look up a status by name (e.g. 'In Progress', 'Done') before creating or updating a task.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		tracker: trackerInput,
		team: z
			.string()
			.min(1)
			.nullish()
			.describe("Linear only: team key, e.g. ENG."),
	}),
	async run(input, ctx) {
		if ((await resolveTracker(ctx.api, input.tracker)) === "superset") {
			if (input.team) {
				throw new ToolError("Paradev statuses are shared by every team");
			}
			return { statuses: await ctx.api.task.statuses.list.query() };
		}
		const workspace = await ctx.api.integration.linear.workspace.query({
			organizationId: ctx.organizationId,
		});
		const { team } = input;
		const teams = team
			? [withLookupHint(() => findLinearTeam(workspace, team, "team"))]
			: workspace.teams;
		return {
			statuses: teams.flatMap((linearTeam) =>
				linearTeam.states.map((state) => ({ team: linearTeam.key, ...state })),
			),
		};
	},
});
