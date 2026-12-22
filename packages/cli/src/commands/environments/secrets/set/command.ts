import { readFileSync } from "node:fs";
import { boolean, CLIError, positional, string } from "@superset/cli-framework";
import { environmentsSecretsSet } from "@superset/tools/operations/environments/secrets/set";
import { command } from "../../../../lib/command";
import {
	createCliToolContext,
	runOperation,
} from "../../../../lib/tool-context";

async function readStdin(): Promise<string> {
	const chunks: Buffer[] = [];
	for await (const chunk of process.stdin) {
		chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
	}
	return Buffer.concat(chunks).toString("utf-8");
}

export default command({
	sandbox: false,
	description:
		"Set a variable on an environment, from --body, stdin, or a .env file",
	args: [
		positional("name").desc("Variable name; omit when passing --env-file"),
	],
	options: {
		body: string().alias("b").desc("The value; read from stdin when omitted"),
		envFile: string()
			.alias("f")
			.desc("Set every variable in a .env file instead of one name"),
		visible: boolean().desc(
			"Store it readable in settings instead of as a secret",
		),
		environment: string().desc(
			"Environment ID (see: paradev environments list); required when the organization has several",
		),
	},
	run: async ({ ctx, args, options }) => {
		const tools = createCliToolContext(ctx, {
			host: undefined,
			local: undefined,
		});
		const name = args.name as string | undefined;
		if (options.envFile && (name || options.body)) {
			throw new CLIError("Pass either --env-file or a name with a value");
		}
		if (!options.envFile && !name) {
			throw new CLIError(
				"Provide a variable name, or --env-file to set several",
			);
		}
		const input = {
			environmentId: options.environment ?? undefined,
			visible: options.visible ?? undefined,
		};
		if (options.envFile) {
			return runOperation(
				environmentsSecretsSet,
				{ ...input, envFile: readFileSync(options.envFile, "utf-8") },
				tools,
			);
		}
		const value =
			options.body ?? (process.stdin.isTTY ? undefined : await readStdin());
		if (value === undefined) {
			throw new CLIError(
				"No value given",
				`Pass --body, or pipe it: printf '%s' "$VALUE" | paradev environments secrets set ${name}`,
			);
		}
		return runOperation(
			environmentsSecretsSet,
			{ ...input, key: name, value },
			tools,
		);
	},
});
