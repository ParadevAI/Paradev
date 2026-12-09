export { buildOptions } from "./build";
export type { Audience, CommandConfig, CommandResult } from "./command";
export { createCommand } from "./command";
export {
	generateBashCompletion,
	generateZshCompletion,
} from "./completion";
export type { CliConfig } from "./config";
export { defineConfig, loadConfig } from "./config";
export { CLIError, suggestSimilar } from "./errors";
export type { CliDescription, CommandNode } from "./help";
export {
	generateCommandHelp,
	generateGroupHelp,
	generateRootHelp,
} from "./help";
export type { MiddlewareFn } from "./middleware";
export { middleware } from "./middleware";
export type {
	GenericBuilderInternals,
	ProcessedBuilderConfig,
	TypeOf,
} from "./option";
export { boolean, number, positional, string } from "./option";
export { formatOutput, table } from "./output";
export {
	AGENT_ENV_VARS,
	camelToKebab,
	isAgentMode,
	parseArgv,
} from "./parser";
export type { CommandsPluginOptions } from "./plugin";
export { createCommandsPlugin } from "./plugin";
export type { CliCommand, CliGroup } from "./router";
export { buildTree, filterByAudience, routeCommand } from "./router";
export type { CommandTree, RunOptions } from "./runner";
export { formatError, introspectCli, run } from "./runner";
export type {
	CliSchema,
	SchemaArg,
	SchemaCommand,
	SchemaOption,
} from "./schema";
export { generateSchema } from "./schema";
export { wrapText } from "./wrap-text";
