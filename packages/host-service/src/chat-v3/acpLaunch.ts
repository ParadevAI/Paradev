import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { presetForAcpHarness } from "@superset/chat/core";
import type { HarnessFactory } from "@superset/chat-runtime";
import { isCustomPreset } from "@superset/shared/agent-models";
import type { HostDb } from "../db";
import { ACP_HARNESSES } from "./acpCatalogue";
import { claudeSessionMeta, codexConfigFromArgs } from "./agentArgs";
import { resolveAgentCli } from "./agentCli";
import { buildChatAgentEnv, chatAgentConfig } from "./agentEnv";
import { agentLoginCommand } from "./agentLogin";

function resolveAdapterEntry(packageName: string): string {
	const moduleRequire = createRequire(import.meta.url);
	const pkgJson = moduleRequire.resolve(`${packageName}/package.json`);
	return join(dirname(pkgJson), "dist/index.js");
}

export function withEnvDefaults(
	env: NodeJS.ProcessEnv,
	defaults: Record<string, string> | undefined,
): NodeJS.ProcessEnv {
	return { ...defaults, ...env };
}

export async function resolveAcpLaunch(
	db: HostDb,
	options: Parameters<HarnessFactory>[0],
	projectId?: string,
	signal?: AbortSignal,
) {
	const entry = ACP_HARNESSES[options.harness];
	if (!entry) throw new Error("Unsupported ACP harness");
	const presetId = presetForAcpHarness(options.harness) ?? entry.binary;
	const cli = await resolveAgentCli({
		binary: entry.binary,
		signal,
		minVersion: entry.minVersion,
		install: entry.install,
		upgrade: entry.upgrade,
		env: () =>
			buildChatAgentEnv({
				db,
				cwd: options.cwd,
				workspaceId: options.scopeId,
				projectId,
				terminalId: options.terminalId,
				agentConfigId: options.agentConfigId,
				presetId,
			}),
	});
	const env = withEnvDefaults(cli.env, entry.envDefaults);
	const config = chatAgentConfig(db, options.agentConfigId, presetId);
	const agentArgs =
		config && isCustomPreset(config.presetId) ? config.args : [];
	const sessionMeta =
		presetId === "claude" ? claudeSessionMeta(agentArgs) : undefined;
	if (presetId === "codex")
		env.CODEX_CONFIG = await codexConfigFromArgs(agentArgs, env);
	const loginCommand = agentLoginCommand(entry.binary, env);
	const identity = { command: cli.command, version: cli.version };
	if (!entry.adapter)
		return { ...cli, env, args: entry.args, loginCommand, identity };
	return {
		identity,
		command: process.execPath,
		args: [resolveAdapterEntry(entry.adapter), ...entry.args],
		env: {
			...env,
			...entry.adapterEnv,
			ELECTRON_RUN_AS_NODE: "1",
			[entry.executableEnv]: cli.command,
		},
		loginCommand,
		sessionMeta,
	};
}
export type AcpLaunch = Awaited<ReturnType<typeof resolveAcpLaunch>>;
