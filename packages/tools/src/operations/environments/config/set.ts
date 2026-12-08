import { z } from "zod";
import { defineOperation } from "../../../operation";
import { environmentIdInput } from "../shared-inputs";
import { changeKey } from "./config-keys";
import { configChangeSummary } from "./summary";

function valuesToTry(text: string): unknown[] {
	try {
		return [JSON.parse(text), text];
	} catch {
		return [text];
	}
}

export const environmentsConfigSet = defineOperation({
	name: "environments_config_set",
	cli: ["environments", "config", "set"],
	title: "Set environment config key",
	description:
		"Set one dotted key of an environment's config.toml, such as `mcp.allow` or `terminals.dev.run`, keeping the rest. `value` is read as JSON when the key accepts that, else as text (e.g. '[\"linear@superset\"]' or 'bun dev'). Fails when the result is not a valid config, or when the config changed since it was read. New workspaces use it only after environments_rebuild.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		idempotentHint: true,
		openWorldHint: false,
	},
	input: z.object({
		environmentId: environmentIdInput,
		key: z
			.string()
			.min(1)
			.describe("Dotted key, such as mcp.allow or terminals.dev.run."),
		value: z.string().describe("The value, as JSON or as text."),
	}),
	run: (input, ctx) =>
		changeKey({
			api: ctx.api,
			organizationId: ctx.organizationId,
			environment: input.environmentId,
			key: input.key,
			values: valuesToTry(input.value),
		}),
	summary: (output, input) => configChangeSummary(output, input.key),
});
