import { z } from "zod";
import { defineOperation } from "../../operation";
import { optionalish } from "./inputs";

export const pagesWatchList = defineOperation({
	name: "pages_watch_list",
	cli: ["pages", "watch", "list"],
	title: "List watched pages",
	description:
		"List the pages a host is watching for new comments, with the terminal and agent each page's comments are sent to. A publish from an agent's terminal starts a watch; stop one with pages_watch_stop.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		hostId: z.string().min(1).describe("Host machineId whose watches to list."),
		workspaceId: optionalish(z.string().uuid()).describe(
			"Only pages watched from this workspace.",
		),
	}),
	async run(input, ctx) {
		const host = await ctx.host(input.hostId);
		return host.pageWatch.getAll.query(
			input.workspaceId ? { workspaceId: input.workspaceId } : undefined,
		);
	},
});
