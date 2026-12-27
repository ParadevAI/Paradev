import { z } from "zod";
import { defineOperation } from "../../operation";
import { cloudWorkspaceIdInput } from "./cloud-id-input";

export const workspacesRestart = defineOperation({
	name: "workspaces_restart",
	cli: ["workspaces", "restart"],
	title: "Restart cloud workspace",
	description:
		"Restart a cloud workspace: end every terminal and agent on it so they start again with the current agent sign-ins. Files survive.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: false,
	},
	input: z.object({ id: cloudWorkspaceIdInput }),
	async run(input, ctx) {
		const { restarted } = await ctx.api.cloudWorkspace.restart.mutate({
			id: input.id,
		});
		return { id: input.id, restarted };
	},
	summary: ({ id }) => `Restarted cloud workspace ${id}`,
});
