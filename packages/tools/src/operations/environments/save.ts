import { z } from "zod";
import { defineOperation } from "../../operation";
import { promoteWorkspace } from "./lib/promote-workspace";
import { scopeInput } from "./shared-inputs";

export const environmentsSave = defineOperation({
	name: "environments_save",
	cli: ["environments", "save"],
	title: "Save workspace as environment",
	description:
		"Save a ready cloud workspace as a new environment that new workspaces fork from. Restarts the workspace. The snapshot can take minutes; this waits for it. Returns the new environment.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		workspaceId: z.string().uuid().describe("Cloud workspace ID."),
		name: z.string().min(1).max(100).describe("Name for the new environment."),
		scope: scopeInput
			.optional()
			.describe(
				"Who can use it. Default: the same as the workspace's environment.",
			),
	}),
	async run(input, ctx) {
		return promoteWorkspace({
			api: ctx.api,
			organizationId: ctx.organizationId,
			workspaceId: input.workspaceId,
			into: { name: input.name },
			scope: input.scope,
		});
	},
	summary(saved) {
		return `Saved ${saved.name} (${saved.id}, ${saved.scope}); new workspaces on it fork from ${saved.sourceRef}`;
	},
});
