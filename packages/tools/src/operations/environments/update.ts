import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { resolveEnvironment } from "./lib/resolve-environment";
import { environmentIdInput, scopeInput } from "./shared-inputs";

export const environmentsUpdate = defineOperation({
	name: "environments_update",
	cli: ["environments", "update"],
	title: "Update environment",
	description:
		"Rename an environment, change who can use it, or set the config.toml its builds and cloud workspaces run. Pass `config` as the TOML text, or null to remove it so the cloud reads the primary repository's own .paradev/config.toml again. A new config takes effect on the next environments_rebuild. Returns the environment.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		environmentId: environmentIdInput,
		name: z.string().min(1).max(100).optional().describe("New name."),
		scope: scopeInput.optional().describe("Who can use it."),
		config: z
			.string()
			.nullable()
			.optional()
			.describe(
				"config.toml contents to store as the environment's config, or null to remove it.",
			),
	}),
	async run(input, ctx) {
		if (!input.name && !input.scope && input.config === undefined) {
			throw new ToolError(
				"Nothing to change",
				"Pass --name, --scope, --config or --clear-config",
			);
		}
		const environment = await resolveEnvironment(
			ctx.api,
			ctx.organizationId,
			input.environmentId,
		);
		return ctx.api.environment.update.mutate({
			id: environment.id,
			name: input.name,
			scope: input.scope,
			config: input.config,
		});
	},
	summary(updated, input) {
		const rebuild = `paradev environments rebuild ${updated.id}`;
		return input.config === undefined
			? `Updated ${updated.name}`
			: updated.config
				? `Updated ${updated.name}; run ${rebuild} to build it with this config`
				: `Cleared ${updated.name}'s config; the cloud reads the primary repository's .paradev/config.toml again. Run ${rebuild} to build from it`;
	},
});
