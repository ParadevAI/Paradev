import { resolveAgentLaunchPresetId } from "@superset/shared/agent-models";
import { getPresetById } from "@superset/shared/host-agent-presets";
import { asc, eq } from "drizzle-orm";
import type { HostDb } from "../db";
import { hostAgentConfigs } from "../db/schema";
import { resolveDefaultAccountEnv } from "../trpc/router/usage/default-account";

export interface ResolvedHostAgentConfig {
	id: string;
	presetId: string;
	label: string;
	command: string;
	args: string[];
	promptTransport: "argv" | "stdin";
	promptArgs: string[];
	resumeArgs: string[];
	forkArgs: string[];
	env: Record<string, string>;
}

function parseArgv(value: string): string[] {
	try {
		const parsed = JSON.parse(value);
		if (
			!Array.isArray(parsed) ||
			parsed.some((entry) => typeof entry !== "string")
		) {
			return [];
		}
		return parsed as string[];
	} catch {
		return [];
	}
}

function parseEnv(value: string): Record<string, string> {
	try {
		const parsed = JSON.parse(value);
		if (
			parsed === null ||
			typeof parsed !== "object" ||
			Array.isArray(parsed) ||
			Object.values(parsed).some((entry) => typeof entry !== "string")
		) {
			return {};
		}
		return parsed as Record<string, string>;
	} catch {
		return {};
	}
}

function rowToConfig(
	row: typeof hostAgentConfigs.$inferSelect,
): ResolvedHostAgentConfig {
	return {
		id: row.id,
		presetId: row.presetId,
		label: row.label,
		command: row.command,
		args: parseArgv(row.argsJson),
		promptTransport: row.promptTransport as "argv" | "stdin",
		promptArgs: parseArgv(row.promptArgsJson),
		resumeArgs: parseArgv(row.resumeArgsJson),
		forkArgs: parseArgv(row.forkArgsJson),
		env: parseEnv(row.envJson),
	};
}

/**
 * Look up a HostAgentConfig by its instance id first, then fall back to the
 * lowest-`order` row matching by presetId. Preset ids are short slugs;
 * instance ids are UUIDs — they don't collide.
 */
export function resolveHostAgentConfig(
	db: HostDb,
	agent: string,
): ResolvedHostAgentConfig | null {
	const byId = db
		.select()
		.from(hostAgentConfigs)
		.where(eq(hostAgentConfigs.id, agent))
		.get();
	if (byId) return rowToConfig(byId);

	const byPreset = db
		.select()
		.from(hostAgentConfigs)
		.where(eq(hostAgentConfigs.presetId, agent))
		.orderBy(asc(hostAgentConfigs.displayOrder))
		.get();
	if (byPreset) return rowToConfig(byPreset);

	return null;
}

function commandExecutable(command: string): string {
	const [commandToken = ""] = command.trim().split(/\s+/);
	return (commandToken.split(/[\\/]/).pop() ?? "")
		.toLowerCase()
		.replace(/\.exe$/, "");
}

/**
 * How to relaunch an ended session. A hook reports only the builtin agent, so
 * a host with no row for it falls back to a custom agent that runs the same
 * binary, then to the preset. The preset's flags are dropped: they can skip
 * permission prompts, which the user never chose here.
 */
export function resolveRelaunchAgentConfig(
	db: HostDb,
	agent: string,
): ResolvedHostAgentConfig | null {
	const installed = resolveHostAgentConfig(db, agent);
	if (installed) return installed;
	const preset = getPresetById(agent);
	if (!preset) return null;

	const custom = db
		.select()
		.from(hostAgentConfigs)
		.where(eq(hostAgentConfigs.presetId, "custom"))
		.orderBy(asc(hostAgentConfigs.displayOrder))
		.all()
		.map(rowToConfig)
		.find((config) => commandExecutable(config.command) === preset.command);
	if (custom) {
		return {
			...custom,
			presetId: preset.presetId,
			resumeArgs:
				custom.resumeArgs.length > 0 ? custom.resumeArgs : preset.resumeArgs,
		};
	}

	const firstFlag = preset.args.findIndex((arg) => arg.startsWith("-"));
	return {
		...preset,
		id: preset.presetId,
		args: firstFlag === -1 ? preset.args : preset.args.slice(0, firstFlag),
	};
}

/**
 * The account env an agent config launches under. The Usage tab's default
 * account supplies `CLAUDE_CONFIG_DIR` / `CODEX_HOME`, and per-agent env
 * wins, so a "Claude (work)" agent with its own config dir stays pinned.
 * Anything that reads the agent's session store must look where this points.
 */
export function agentLaunchEnv(
	db: HostDb,
	config: Pick<ResolvedHostAgentConfig, "presetId" | "env">,
): Record<string, string> {
	return { ...resolveDefaultAccountEnv(db, config.presetId), ...config.env };
}

export function chatLaunchPresetId(
	config: Pick<ResolvedHostAgentConfig, "presetId" | "command">,
): string {
	const launchPresetId = resolveAgentLaunchPresetId(
		config.presetId,
		config.command,
	);
	if (!config.presetId.startsWith("custom")) return launchPresetId;
	const executable = commandExecutable(config.command);
	return executable === "claude" || executable === "codex"
		? executable
		: launchPresetId;
}
