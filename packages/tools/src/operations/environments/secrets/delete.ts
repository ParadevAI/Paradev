import { z } from "zod";
import { defineOperation } from "../../../operation";
import { resolveEnvironment } from "../lib/resolve-environment";
import { optionalEnvironmentIdInput } from "../shared-inputs";

export const environmentsSecretsDelete = defineOperation({
	name: "environments_secrets_delete",
	cli: ["environments", "secrets", "delete"],
	title: "Delete environment variable",
	description:
		"Delete a variable from an environment. New cloud workspaces no longer get it.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: false,
	},
	input: z.object({
		environmentId: optionalEnvironmentIdInput,
		key: z.string().min(1).describe("Variable name."),
	}),
	async run(input, ctx) {
		const environment = await resolveEnvironment(
			ctx.api,
			ctx.organizationId,
			input.environmentId,
		);
		await ctx.api.environment.secrets.remove.mutate({
			environmentId: environment.id,
			key: input.key,
		});
		return { environment: environment.name, key: input.key };
	},
	summary(output) {
		return `Deleted ${output.key} from ${output.environment}`;
	},
});
