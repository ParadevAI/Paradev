import { readFileSync } from "node:fs";
import { CLIError, positional } from "@superset/cli-framework";
import { command } from "../../../../lib/command";
import { changeKey } from "../configKeys";

function valuesToTry(text: string): unknown[] {
	try {
		return [JSON.parse(text), text];
	} catch {
		return [text];
	}
}

export default command({
	description:
		"Set one key of an environment's config.toml; the value is JSON when the key takes it, else text, and @path reads it from a file",
	args: [
		positional("environment").required().desc("Environment ID"),
		positional("key")
			.required()
			.desc("Dotted key, such as mcp.allow or terminals.dev.run"),
		positional("value")
			.required()
			.desc(
				`The value, such as '["linear@superset"]', "bun dev" or @install.sh`,
			),
	],
	run: async ({ ctx, args }) => {
		const organizationId = ctx.config.organizationId;
		if (!organizationId) {
			throw new CLIError("No active organization", "Run: paradev auth login");
		}
		const value = args.value as string;
		const text = value.startsWith("@")
			? readFileSync(value.slice(1), "utf-8").trimEnd()
			: value;
		return changeKey({
			api: ctx.api,
			organizationId,
			environment: args.environment as string,
			key: args.key as string,
			values: valuesToTry(text),
		});
	},
});
