import { z } from "zod";
import { defineOperation } from "../../../operation";
import { environmentIdInput } from "../shared-inputs";
import { changeKey } from "./config-keys";
import { configChangeSummary } from "./summary";

export const environmentsConfigUnset = defineOperation({
	name: "environments_config_unset",
	cli: ["environments", "config", "unset"],
	title: "Remove environment config key",
	description:
		"Remove one dotted key, such as `mcp.allow` or `terminals.dev`, from an environment's config.toml. Removing the last key clears the config, and the cloud then reads the primary repository's .paradev/config.toml. Fails when the key is not set. New workspaces use the change only after environments_rebuild.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		idempotentHint: false,
		openWorldHint: false,
	},
	input: z.object({
		environmentId: environmentIdInput,
		key: z
			.string()
			.min(1)
			.describe("Dotted key, such as mcp.allow or terminals.dev."),
	}),
	run: (input, ctx) =>
		changeKey({
			api: ctx.api,
			organizationId: ctx.organizationId,
			environment: input.environmentId,
			key: input.key,
			values: [undefined],
		}),
	summary: (output, input) => configChangeSummary(output, input.key),
});
