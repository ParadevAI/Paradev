import { z } from "zod";
import { ToolError } from "../../../errors";
import { defineOperation } from "../../../operation";
import { resolveEnvironment } from "../lib/resolve-environment";
import { environmentIdInput } from "../shared-inputs";
import { keyValue, storedConfig } from "./config-keys";

const NO_CONFIG =
	"has no config; the cloud reads the primary repository's .paradev/config.toml";

export const environmentsConfigGet = defineOperation({
	name: "environments_config_get",
	cli: ["environments", "config", "get"],
	title: "Read environment config",
	description:
		"Read an environment's stored config.toml as `config` (null when it has none and the cloud reads the primary repository's .paradev/config.toml), or one dotted key of it, such as `mcp.allow` or `terminals.dev.run`, as `{ key, value }`. Fails when the key is not set.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		environmentId: environmentIdInput,
		key: z
			.string()
			.min(1)
			.optional()
			.describe("Dotted key, such as mcp.allow or terminals.dev.run."),
	}),
	async run(input, ctx) {
		const environment = await resolveEnvironment(
			ctx.api,
			ctx.organizationId,
			input.environmentId,
		);
		if (!input.key) {
			return { name: environment.name, config: environment.config };
		}
		const value = keyValue(storedConfig(environment.config), input.key);
		if (value === undefined) {
			throw new ToolError(`${input.key} is not set on ${environment.name}`);
		}
		return { name: environment.name, key: input.key, value };
	},
	summary(output) {
		if (!("key" in output)) {
			return output.config?.trimEnd() ?? `${output.name} ${NO_CONFIG}`;
		}
		return typeof output.value === "string"
			? output.value
			: JSON.stringify(output.value, null, 2);
	},
});
