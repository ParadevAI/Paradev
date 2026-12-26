import { z } from "zod";
import { defineOperation } from "../../operation";

export const projectsList = defineOperation({
	name: "projects_list",
	cli: ["projects", "list"],
	title: "List projects",
	description:
		"List projects set up on a host. A project is a checked-out repo; projects are host-owned — use hosts_list first to get the hostId. Use this to find a project's id before creating a workspace or scheduling an automation.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		hostId: z
			.string()
			.min(1)
			.describe(
				"Host machineId to query. See `hosts_list` to enumerate accessible hosts.",
			),
	}),
	async run(input, ctx) {
		const host = await ctx.host(input.hostId);
		return host.project.list.query();
	},
});
