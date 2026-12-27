import { defineOperation } from "../../operation";
import { resolveGrantees } from "./resolve-grantees";
import { shareInput } from "./share-inputs";

export const workspacesShareAdd = defineOperation({
	name: "workspaces_share_add",
	cli: ["workspaces", "share", "add"],
	title: "Share cloud workspace",
	description:
		"Share a cloud workspace with organization members (by email or user id) or teams (by id). Only its creator can change who it is shared with. `added` lists the new grants; someone who already has access, including the owner, is skipped.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: shareInput,
	async run(input, ctx) {
		const grantees = await resolveGrantees(
			ctx.api,
			input.users ?? [],
			input.teams ?? [],
		);
		const { added } = await ctx.api.cloudWorkspace.sharing.add.mutate({
			id: input.id,
			grantees,
		});
		return { id: input.id, added };
	},
	summary: ({ id, added }) =>
		added.length
			? `Shared cloud workspace ${id} with ${added.length} more`
			: `No new shares on cloud workspace ${id}: each already has access (its owner always does)`,
});
