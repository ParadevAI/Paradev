import { CLIError, positional } from "@superset/cli-framework";
import { command } from "../../../../lib/command";
import { resolveEnvironment } from "../../../../lib/environments";
import { keyValue, storedConfig } from "../configKeys";

export default command({
	description:
		"Print an environment's stored config.toml, or one key of it as JSON",
	args: [
		positional("environment").required().desc("Environment ID"),
		positional("key").desc(
			"Dotted key, such as mcp.allow or terminals.dev.run",
		),
	],
	run: async ({ ctx, args }) => {
		const organizationId = ctx.config.organizationId;
		if (!organizationId) {
			throw new CLIError("No active organization", "Run: paradev auth login");
		}
		const environment = await resolveEnvironment(
			ctx.api,
			organizationId,
			args.environment as string,
		);
		const key = args.key as string | undefined;
		if (!key) {
			return {
				data: { config: environment.config },
				message:
					environment.config?.trimEnd() ??
					`${environment.name} has no config; the cloud reads the primary repository's .paradev/config.toml`,
			};
		}
		const value = keyValue(storedConfig(environment.config), key);
		if (value === undefined) {
			throw new CLIError(`${key} is not set on ${environment.name}`);
		}
		return {
			data: { key, value },
			message:
				typeof value === "string" ? value : JSON.stringify(value, null, 2),
		};
	},
});
