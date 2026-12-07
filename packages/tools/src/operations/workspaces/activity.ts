import { z } from "zod";
import { defineOperation } from "../../operation";
import { cloudWorkspaceIdInput } from "./cloud-id-input";

export const workspacesActivity = defineOperation({
	name: "workspaces_activity",
	cli: ["workspaces", "activity"],
	title: "Cloud workspace activity",
	description:
		"A cloud workspace's timeline, oldest first: renames, visibility changes, project moves, task links, labels, sharing and pull requests, each with who did it (`actor`) and when (`at`).",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({ id: cloudWorkspaceIdInput }),
	run: (input, ctx) => ctx.api.cloudWorkspace.activity.query({ id: input.id }),
});
