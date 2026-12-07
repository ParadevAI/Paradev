import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { presetForAcpHarness } from "@superset/chat/core";
import type { HarnessFactory } from "@superset/chat-runtime";
import type { HostDb } from "../db";
import { ACP_HARNESSES } from "./acpCatalogue";
import { startAgentCli } from "./agentCli";
import { buildChatAgentEnv } from "./agentEnv";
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
	...args: Parameters<typeof startAcpLaunch>
) {
	const { verified, ...launch } = await startAcpLaunch(...args);
	const version = await verified;
	return { ...launch, identity: { ...launch.identity, version } };
}

/** The launch at once; `verified` rejects when the CLI is missing or too old. */
export async function startAcpLaunch(
	db: HostDb,
	options: Parameters<HarnessFactory>[0],
	projectId?: string,
	signal?: AbortSignal,
) {
	const entry = ACP_HARNESSES[options.harness];
	if (!entry) throw new Error("Unsupported ACP harness");
	const { checked: verified, ...cli } = await startAgentCli({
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
				presetId: presetForAcpHarness(options.harness) ?? entry.binary,
			}),
	});
	const env = withEnvDefaults(cli.env, entry.envDefaults);
	const loginCommand = agentLoginCommand(entry.binary, env);
	const identity = { command: cli.command };
	if (!entry.adapter)
		return { ...cli, env, args: entry.args, loginCommand, identity, verified };
	return {
		identity,
		verified,
		command: process.execPath,
		args: [resolveAdapterEntry(entry.adapter), ...entry.args],
		env: {
			...env,
			...entry.adapterEnv,
			ELECTRON_RUN_AS_NODE: "1",
			[entry.executableEnv]: cli.command,
		},
		loginCommand,
	};
}
export type AcpLaunch = Awaited<ReturnType<typeof resolveAcpLaunch>>;
