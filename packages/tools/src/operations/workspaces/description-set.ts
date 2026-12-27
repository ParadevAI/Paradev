import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { cloudWorkspaceIdInput } from "./cloud-id-input";

export const workspacesDescriptionSet = defineOperation({
	name: "workspaces_description_set",
	cli: ["workspaces", "description", "set"],
	title: "Set cloud workspace description",
	description:
		"Replace a cloud workspace's description, the markdown shown on its page (workspaces_get returns the current one).",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: false,
	},
	input: z.object({
		id: cloudWorkspaceIdInput,
		description: z.string().describe("The new description, as markdown."),
	}),
	async run(input, ctx) {
		const description = input.description.trim();
		if (!description) {
			throw new ToolError(
				"Empty description",
				"Pass the description or pipe it in",
			);
		}
		const result = await ctx.api.cloudWorkspace.setDescription.mutate({
			id: input.id,
			description,
		});
		return { id: input.id, description: result.description };
	},
	summary: () => "Description updated",
});
