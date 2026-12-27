import { rawErrorMessage } from "@superset/i18n/errors";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { resolveGrantees } from "./resolve-grantees";
import { shareInput } from "./share-inputs";

export const workspacesShareRemove = defineOperation({
	name: "workspaces_share_remove",
	cli: ["workspaces", "share", "remove"],
	title: "Stop sharing cloud workspace",
	description:
		"Stop sharing a cloud workspace with organization members (by email or user id) or teams (by id). Only its creator can change who it is shared with. `removed` counts the grants taken away; it does not change the workspace's visibility.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: false,
	},
	input: shareInput,
	async run(input, ctx) {
		const grantees = await resolveGrantees(
			ctx.api,
			input.users ?? [],
			input.teams ?? [],
		);
		let removed = 0;
		for (const grantee of grantees) {
			try {
				const result = await ctx.api.cloudWorkspace.sharing.remove.mutate({
					id: input.id,
					grantee,
				});
				if (result.removed) removed++;
			} catch (error) {
				if (removed === 0) throw error;
				throw new ToolError(
					`Stopped sharing with ${removed}, then failed: ${rawErrorMessage(error)}`,
					"workspaces_share_list or `paradev workspaces share list` shows who still has access",
				);
			}
		}
		return { id: input.id, removed };
	},
	summary: ({ id, removed }) =>
		removed
			? `Stopped sharing cloud workspace ${id} with ${removed}`
			: `Cloud workspace ${id} was not shared with them`,
});
