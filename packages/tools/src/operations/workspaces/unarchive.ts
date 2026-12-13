import { z } from "zod";
import { defineOperation } from "../../operation";
import { cloudWorkspaceIdInput } from "./cloud-id-input";

export const workspacesUnarchive = defineOperation({
	name: "workspaces_unarchive",
	cli: ["workspaces", "unarchive"],
	title: "Restore cloud workspace",
	description:
		"Restore an archived cloud workspace (one removed with workspaces_delete). Within 7 days of archiving it keeps its disk; after that it starts fresh from its environment. `unarchived: false` means it was not archived.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({ id: cloudWorkspaceIdInput }),
	async run(input, ctx) {
		const { unarchived } = await ctx.api.cloudWorkspace.unarchive.mutate({
			id: input.id,
		});
		return { id: input.id, unarchived };
	},
	summary: ({ id, unarchived }) =>
		unarchived
			? `Restored cloud workspace ${id}`
			: `Cloud workspace ${id} is not archived`,
});
