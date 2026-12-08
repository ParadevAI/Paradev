import { z } from "zod";
import { defineOperation } from "../../operation";
import { cloudWorkspaceIdInput } from "./cloud-id-input";

export const workspacesShareList = defineOperation({
	name: "workspaces_share_list",
	cli: ["workspaces", "share", "list"],
	title: "Cloud workspace sharing",
	description:
		"Who a cloud workspace is shared with: its owner, its visibility (`just_me`, or `org` for the whole organization), and each user, team or pending email invitation granted access by name.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({ id: cloudWorkspaceIdInput }),
	run: (input, ctx) =>
		ctx.api.cloudWorkspace.sharing.get.query({ id: input.id }),
	summary: (sharing) =>
		[
			`Owner:      ${sharing.owner?.email ?? sharing.owner?.name ?? "—"}`,
			`Visibility: ${sharing.visibility}`,
			`Shared with: ${sharing.grantees.length ? "" : sharing.visibility === "org" ? "no one by name (the whole organization can see it)" : "nobody"}`,
			...sharing.grantees.map((grantee) =>
				grantee.kind === "user"
					? `  user ${grantee.email} (${grantee.userId})`
					: grantee.kind === "team"
						? `  team ${grantee.name} (${grantee.teamId})`
						: `  invitation ${grantee.email}`,
			),
		].join("\n"),
});
