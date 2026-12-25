import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { acpStartModes, presetForAcpHarness } from "@superset/chat/core";
import { AGENT_DEFAULT_MODE } from "@superset/chat/protocol";
import type { HarnessFactory } from "@superset/chat-runtime";
import type { HostDb } from "../db";
import { ACP_HARNESSES, type AcpHarness } from "./acpCatalogue";
import { resolveAgentCli } from "./agentCli";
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

export function launchArgs(
	entry: AcpHarness,
	options: Pick<
		Parameters<HarnessFactory>[0],
		"harness" | "modeId" | "resume" | "fork"
	>,
): string[] {
	if (!entry.modeFlag) return entry.args;
	if (options.modeId === AGENT_DEFAULT_MODE) return entry.args;
	if (options.modeId !== undefined) {
		const allowed = acpStartModes(presetForAcpHarness(options.harness))?.modes;
		if (allowed && !allowed.some((mode) => mode.id === options.modeId)) {
			throw new Error(
				`Unsupported mode "${options.modeId}" for ${options.harness}. Allowed modes: ${allowed.map((mode) => mode.id).join(", ")}.`,
			);
		}
		return [...entry.args, entry.modeFlag, options.modeId];
	}
	if (!options.resume && !options.fork && entry.startModeId) {
		return [...entry.args, entry.modeFlag, entry.startModeId];
	}
	return entry.args;
}

export async function resolveAcpLaunch(
	db: HostDb,
	options: Parameters<HarnessFactory>[0],
	projectId?: string,
	signal?: AbortSignal,
) {
	const entry = ACP_HARNESSES[options.harness];
	if (!entry) throw new Error("Unsupported ACP harness");
	const cli = await resolveAgentCli({
		binary: entry.binary,
		signal,
		minVersion: entry.minVersion,
		install: entry.install,
		upgrade: entry.upgrade,
		verify: entry.verify,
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
	const args = launchArgs(entry, options);
	const loginCommand = agentLoginCommand(entry.binary, env);
	const identity = { command: cli.command, version: cli.version };
	if (!entry.adapter) return { ...cli, env, args, loginCommand, identity };
	return {
		identity,
		command: process.execPath,
		args: [resolveAdapterEntry(entry.adapter), ...args],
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
