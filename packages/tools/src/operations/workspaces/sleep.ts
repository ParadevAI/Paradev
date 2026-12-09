import { z } from "zod";
import { defineOperation } from "../../operation";
import { cloudWorkspaceIdInput } from "./cloud-id-input";

export const workspacesSleep = defineOperation({
	name: "workspaces_sleep",
	cli: ["workspaces", "sleep"],
	title: "Put cloud workspace to sleep",
	description:
		"Put a cloud workspace to sleep: its sandbox stops and costs storage only; every terminal and agent on it ends, files survive. Using it again (opening it, or a tool that reaches it) wakes it. `stopped: false` means it was already asleep.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: false,
	},
	input: z.object({ id: cloudWorkspaceIdInput }),
	async run(input, ctx) {
		const { stopped } = await ctx.api.cloudWorkspace.sleep.mutate({
			id: input.id,
		});
		return { id: input.id, stopped };
	},
	summary: ({ id, stopped }) =>
		stopped
			? `Cloud workspace ${id} is asleep`
			: `Cloud workspace ${id} was already asleep`,
});
