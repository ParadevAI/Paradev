import { z } from "zod";
import { defineOperation } from "../../operation";
import { promoteWorkspace } from "./lib/promote-workspace";
import { resolveEnvironment } from "./lib/resolve-environment";
import { environmentIdInput, scopeInput } from "./shared-inputs";

export const environmentsReplace = defineOperation({
	name: "environments_replace",
	cli: ["environments", "replace"],
	title: "Replace environment snapshot",
	description:
		"Replace an environment's snapshot with a ready cloud workspace, keeping its id, name and variables. Restarts the workspace. The old snapshot is deleted and this cannot be undone: ask the user before you call it, then pass `confirm: true`. Returns the environment.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: true,
	},
	input: z.object({
		environmentId: environmentIdInput,
		workspaceId: z.string().uuid().describe("Cloud workspace ID."),
		scope: scopeInput.optional().describe("Also change who can use it."),
		confirm: z
			.literal(true)
			.describe("Must be true, after the user agreed to replace it."),
	}),
	async run(input, ctx) {
		const { id } = await resolveEnvironment(
			ctx.api,
			ctx.organizationId,
			input.environmentId,
		);
		const environment = await ctx.api.environment.get.query({ id });
		return promoteWorkspace({
			api: ctx.api,
			organizationId: ctx.organizationId,
			workspaceId: input.workspaceId,
			into: { environment },
			scope: input.scope,
		});
	},
	summary(saved) {
		return `Replaced ${saved.name} (${saved.id}); new workspaces on it fork from ${saved.sourceRef}`;
	},
});
