import { isCloudWorkspaceIgnoredEnvName } from "@superset/shared/agent-credentials";
import { parseEnvContent } from "@superset/shared/env-file";
import { z } from "zod";
import { ToolError } from "../../../errors";
import { defineOperation } from "../../../operation";
import { planEnvFile } from "../lib/plan-env-file";
import { resolveEnvironment } from "../lib/resolve-environment";
import { optionalEnvironmentIdInput } from "../shared-inputs";

export const environmentsSecretsSet = defineOperation({
	name: "environments_secrets_set",
	cli: ["environments", "secrets", "set"],
	title: "Set environment variables",
	description:
		"Set a variable on an environment from `key` and `value`, or every variable in .env file contents passed as `envFile`. From a .env file, names the sandbox owns and agent API keys are skipped with the reason. Values are stored as secrets unless `visible` is true. Cloud workspaces ignore agent API keys; agents sign in with: paradev connections agents set <agent>.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		environmentId: optionalEnvironmentIdInput,
		key: z
			.string()
			.min(1)
			.optional()
			.describe("Variable name. Omit when passing envFile."),
		value: z.string().optional().describe("The value for `key`."),
		envFile: z
			.string()
			.optional()
			.describe(
				"Contents of a .env file; sets every variable in it instead of one key.",
			),
		visible: z
			.boolean()
			.optional()
			.describe(
				"Store it readable in settings instead of as a secret. Default false.",
			),
	}),
	async run(input, ctx) {
		if (input.envFile !== undefined && (input.key || input.value)) {
			throw new ToolError("Pass either envFile or a key with a value");
		}
		let entries: Array<{ key: string; value: string }>;
		let skipped: Array<{ key: string; reason: string }> = [];
		if (input.envFile !== undefined) {
			const plan = planEnvFile(parseEnvContent(input.envFile));
			entries = plan.set;
			skipped = plan.skipped;
			if (entries.length === 0) {
				throw new ToolError(
					"No variables to set from the .env file",
					skipped.length
						? skipped
								.map((entry) => `Skipped ${entry.key}: ${entry.reason}`)
								.join("\n")
						: undefined,
				);
			}
		} else if (!input.key) {
			throw new ToolError(
				"Provide a variable name, or a .env file to set several",
			);
		} else if (input.value === undefined) {
			throw new ToolError(`No value given for ${input.key}`);
		} else {
			entries = [{ key: input.key, value: input.value }];
		}

		const environment = await resolveEnvironment(
			ctx.api,
			ctx.organizationId,
			input.environmentId,
		);
		for (const entry of entries) {
			await ctx.api.environment.secrets.set.mutate({
				environmentId: environment.id,
				key: entry.key,
				value: entry.value,
				sensitive: !input.visible,
			});
		}
		const keys = entries.map((entry) => entry.key);
		const agentKeys = keys.filter(isCloudWorkspaceIgnoredEnvName);
		const warnings = [
			...(agentKeys.length === 0
				? []
				: [
						`Cloud workspaces ignore ${agentKeys.join(", ")}. Sign agents in with: paradev connections agents set <agent>`,
					]),
			...skipped.map((entry) => `Skipped ${entry.key}: ${entry.reason}`),
		];
		return { environment: environment.name, keys, skipped, warnings };
	},
	summary(output) {
		const set =
			output.keys.length === 1
				? `Set ${output.keys[0]} on ${output.environment}`
				: `Set ${output.keys.length} variables on ${output.environment}: ${output.keys.join(", ")}`;
		return [
			set,
			...output.warnings.map((warning) => `Warning: ${warning}`),
		].join("\n");
	},
});
