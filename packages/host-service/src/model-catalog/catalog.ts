import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import { homedir } from "node:os";
import { promisify } from "node:util";
import type {
	AvailableCommand,
	SessionConfigOption,
} from "@superset/chat/protocol";
import { createAcpAdapter } from "@superset/chat-runtime";
import type { AgentModelCatalog } from "@superset/shared/agent-models";
import {
	type CliModelListingPresetId,
	getAgentModelListing,
	getAgentModelSupport,
	PINNED_GROUP,
	resolveAgentLaunchPresetId,
	uniqueModels,
} from "@superset/shared/agent-models";
import { eq } from "drizzle-orm";
import { acpHarnessForPreset } from "../chat-v3/acpCatalogue";
import { acpHarnessFactory } from "../chat-v3/acpHarnesses";
import { type AcpLaunch, resolveAcpLaunch } from "../chat-v3/acpLaunch";
import { agentCliCommand } from "../chat-v3/agentCli";
import type { HostDb } from "../db";
import { workspaces } from "../db/schema";
import { getProjectIncludingDeleted } from "../projects/local-project-store";
import { waitForSandboxManagedEnv } from "../runtime/sandbox-managed-env";
import { buildHostLaunchEnv, waitForTerminalBaseEnv } from "../terminal/env";
import {
	agentLaunchEnv,
	chatLaunchPresetId,
	resolveHostAgentConfig,
} from "../terminal-agents/agent-config";
import { isTombstoned } from "../workspaces/archive-state";
import { ModelCatalogCache } from "./cache";
import { CLI_MODEL_PARSERS, effortModelFamilies } from "./cli-listings";
import { discoverCodexModels } from "./codex";
import { abortable, DISCOVERY_DEADLINE_MS, NoModelListing } from "./discovery";
import { enrichModels, refreshModelMetadata } from "./metadata";
import { hasTerminalCatalog, recordTerminalCatalog } from "./reported";

const execFileAsync = promisify(execFile);
const caches = new WeakMap<HostDb, ModelCatalogCache>();
const COMMANDS_WAIT_MS = 10_000;
/** The commands of the latest chat probe for each probe key, until a command query takes them. */
type ProbedCommands = { at: number; commands: Promise<AvailableCommand[]> };
const probedCommands = new WeakMap<HostDb, Map<string, ProbedCommands>>();
const commandCaches = new WeakMap<
	HostDb,
	ModelCatalogCache<AvailableCommand[]>
>();
const PROBED_COMMANDS_TTL_MS = 60_000;
class NoCommands extends Error {}

function commandsOf(db: HostDb): Map<string, ProbedCommands> {
	let commands = probedCommands.get(db);
	if (!commands) {
		commands = new Map();
		probedCommands.set(db, commands);
	}
	return commands;
}

async function context(
	db: HostDb,
	agent: string,
	surface: "chat" | "terminal",
	workspaceId?: string,
	projectId?: string,
	signal?: AbortSignal,
) {
	const config = resolveHostAgentConfig(db, agent);
	if (!config) throw new Error("Unknown agent config");
	const workspace = workspaceId
		? db.query.workspaces
				.findFirst({ where: eq(workspaces.id, workspaceId) })
				.sync()
		: undefined;
	if (workspaceId && (!workspace || isTombstoned(workspace)))
		throw new Error("Unknown workspace");
	const project = getProjectIncludingDeleted(
		db,
		workspace?.projectId ?? projectId ?? "",
	);
	if (projectId && (!project || project.deletedAt))
		throw new Error("Unknown project");
	const cwd = workspace?.worktreePath ?? project?.repoPath ?? homedir();
	await Promise.all([waitForTerminalBaseEnv(), waitForSandboxManagedEnv()]);
	signal?.throwIfAborted();
	const presetId =
		surface === "chat"
			? chatLaunchPresetId(config)
			: resolveAgentLaunchPresetId(config.presetId, config.command);
	const env = {
		...buildHostLaunchEnv({
			cwd,
			workspaceId: workspaceId ?? "",
			workspacePath: cwd,
			rootPath: project?.repoPath ?? cwd,
		}),
		...agentLaunchEnv(db, config),
	};
	const harness = acpHarnessForPreset(presetId);
	const options = {
		harness: harness ?? "",
		cwd,
		scopeId: workspaceId ?? "",
		sessionId: `model-discovery-${crypto.randomUUID()}`,
		agentConfigId: config.id,
	};
	const launch: AcpLaunch | undefined =
		surface === "chat" && harness
			? await resolveAcpLaunch(db, options, projectId, signal)
			: undefined;
	const command = launch?.command ?? agentCliCommand(config.command, env);
	let executableRevision: number | undefined;
	try {
		executableRevision = statSync(command).mtimeMs;
	} catch {}
	const key = createHash("sha256")
		.update(
			JSON.stringify([
				config,
				surface,
				cwd,
				launch ?? env,
				command,
				executableRevision,
			]),
		)
		.digest("hex");
	return { config, cwd, presetId, env, key, launch, options };
}

type Discovered = Pick<AgentModelCatalog, "models" | "defaultModel">;
type Context = Awaited<ReturnType<typeof context>>;

function bundledCatalog(presetId: string): AgentModelCatalog {
	return {
		models: getAgentModelSupport(presetId)?.models ?? [],
		availability: "unknown",
	};
}

export function fromConfigOptions(
	options: SessionConfigOption[],
	listing?: {
		presetId: string;
		availableModels?: { modelId: string; name: string }[];
	},
): Discovered {
	const model = options.find((entry) => entry.category === "model");
	if (!model) throw new NoModelListing();
	const current = model.options.find(
		(entry) => entry.id === model.currentValue,
	);
	const selectable = new Set(model.options.map((option) => option.id));
	const variants = listing?.availableModels?.filter(
		(entry) => !selectable.has(entry.modelId),
	);
	const families =
		listing && variants?.length
			? effortModelFamilies(listing.presetId, variants)
			: [];
	const effortsByModel = new Map(
		families.map((entry) => [entry.id, entry.efforts]),
	);
	return {
		models: model.options.map((option) => {
			const efforts = effortsByModel.get(option.id);
			return efforts ? { ...option, efforts } : option;
		}),
		...(current
			? { defaultModel: { id: current.id, label: current.label } }
			: {}),
	};
}

async function fromAcp(
	adapter: Pick<
		ReturnType<typeof createAcpAdapter>,
		"discoverModels" | "discoverCommands" | "dispose"
	>,
	cwd: string,
	signal: AbortSignal,
	presetId: string,
	onCommands?: (commands: Promise<AvailableCommand[]>) => void,
): Promise<Discovered> {
	let disposeLater = false;
	try {
		if (!adapter.discoverModels) throw new NoModelListing();
		const { configOptions, availableModels } = await abortable(
			adapter.discoverModels(cwd),
			signal,
		);
		if (onCommands && adapter.discoverCommands) {
			disposeLater = true;
			onCommands(
				adapter
					.discoverCommands(COMMANDS_WAIT_MS)
					.finally(() => adapter.dispose()),
			);
		}
		return fromConfigOptions(configOptions, { presetId, availableModels });
	} finally {
		if (!disposeLater) await adapter.dispose();
	}
}

async function discover(
	db: HostDb,
	ctx: Context,
	surface: "chat" | "terminal",
	signal: AbortSignal,
	onCommands?: (commands: Promise<AvailableCommand[]>) => void,
): Promise<Discovered> {
	const command = agentCliCommand(ctx.config.command, ctx.env);
	const harness = acpHarnessForPreset(ctx.presetId);
	if (surface === "chat" && harness && ctx.launch) {
		const adapter = acpHarnessFactory(
			harness,
			db,
			async () => null,
			undefined,
			{
				launch: ctx.launch,
				startupTimeoutMs: DISCOVERY_DEADLINE_MS,
			},
		)?.(ctx.options);
		if (!adapter) throw new NoModelListing();
		return fromAcp(adapter, ctx.cwd, signal, ctx.presetId, onCommands);
	}
	const listing = getAgentModelListing(ctx.presetId);
	if (surface === "terminal" && listing?.via === "acp")
		return fromAcp(
			createAcpAdapter({
				command,
				args: [...listing.args],
				env: ctx.env,
				cwd: ctx.cwd,
				startupTimeoutMs: DISCOVERY_DEADLINE_MS,
			}),
			ctx.cwd,
			signal,
			ctx.presetId,
		);
	if (listing?.via === "codex-app-server") {
		const bundled = getAgentModelSupport(ctx.presetId)?.models ?? [];
		const models = await discoverCodexModels(
			{ command, env: ctx.env, cwd: ctx.cwd },
			signal,
		);
		return {
			models: models.map((model) => ({
				...model,
				label:
					bundled.find((entry) => entry.id === model.id)?.label ?? model.label,
			})),
		};
	}
	if (surface === "terminal" && listing?.via === "cli") {
		const { stdout } = await execFileAsync(command, [...listing.args], {
			env: ctx.env,
			cwd: ctx.cwd,
			timeout: 10_000,
			maxBuffer: 4 * 1024 * 1024,
			signal,
		});
		const models =
			CLI_MODEL_PARSERS[ctx.presetId as CliModelListingPresetId](stdout);
		if (!models.length) throw new Error("Model listing was not recognized");
		return { models };
	}
	throw new NoModelListing();
}

export async function discoverAgentModels(
	db: HostDb,
	input: {
		agent: string;
		surface: "chat" | "terminal";
		workspaceId?: string;
		projectId?: string;
	},
): Promise<AgentModelCatalog> {
	const signal = AbortSignal.timeout(DISCOVERY_DEADLINE_MS);
	let presetId =
		resolveHostAgentConfig(db, input.agent)?.presetId ?? input.agent;
	let cache = caches.get(db);
	if (!cache) {
		cache = new ModelCatalogCache();
		caches.set(db, cache);
	}
	try {
		const ctx = await abortable(
			context(
				db,
				input.agent,
				input.surface,
				input.workspaceId,
				input.projectId,
				signal,
			),
			signal,
		);
		presetId = ctx.presetId;
		refreshModelMetadata();
		const catalog = await cache.get(ctx.key, async () => {
			try {
				const found = await discover(
					db,
					ctx,
					input.surface,
					signal,
					(commands) =>
						commandsOf(db).set(ctx.key, {
							at: Date.now(),
							commands: commands.catch(() => []),
						}),
				);
				const pinned =
					input.surface === "chat"
						? bundledCatalog(ctx.presetId).models.filter(
								(model) =>
									model.group === PINNED_GROUP &&
									!found.models.some(({ label }) => label === model.label),
							)
						: [];
				return {
					...found,
					models: uniqueModels([...found.models, ...pinned]),
					availability: "reported",
				};
			} catch (error) {
				if (!(error instanceof NoModelListing))
					console.warn("[model-discovery] failed", {
						agent: input.agent,
						surface: input.surface,
						error,
					});
				return bundledCatalog(ctx.presetId);
			}
		});
		if (input.surface === "terminal")
			recordTerminalCatalog(db, ctx.config.id, catalog);
		return { ...catalog, models: enrichModels(catalog.models, ctx.presetId) };
	} catch (error) {
		console.warn("[model-discovery] failed", {
			agent: input.agent,
			surface: input.surface,
			error,
		});
		return bundledCatalog(presetId);
	}
}

/** The commands the agent reports for a new chat here; empty when it reports none. */
export async function discoverAgentCommands(
	db: HostDb,
	input: { agent: string; workspaceId?: string; projectId?: string },
): Promise<AvailableCommand[]> {
	const signal = AbortSignal.timeout(DISCOVERY_DEADLINE_MS);
	let cache = commandCaches.get(db);
	if (!cache) {
		cache = new ModelCatalogCache();
		commandCaches.set(db, cache);
	}
	try {
		const ctx = await abortable(
			context(
				db,
				input.agent,
				"chat",
				input.workspaceId,
				input.projectId,
				signal,
			),
			signal,
		);
		return await cache.get(ctx.key, async () => {
			await discoverAgentModels(db, { ...input, surface: "chat" });
			const probed = commandsOf(db).get(ctx.key);
			commandsOf(db).delete(ctx.key);
			let reported =
				probed && Date.now() - probed.at < PROBED_COMMANDS_TTL_MS
					? probed.commands
					: undefined;
			// A cached model list ran no probe, so nothing was reported for this query.
			if (!reported)
				await discover(db, ctx, "chat", signal, (commands) => {
					reported = commands.catch(() => []);
				}).catch((error) => {
					if (!reported || !(error instanceof NoModelListing)) throw error;
				});
			const commands = (await reported) ?? [];
			if (commands.length === 0) throw new NoCommands();
			return commands;
		});
	} catch (error) {
		if (!(error instanceof NoCommands))
			console.warn("[command-discovery] failed", { agent: input.agent, error });
		return [];
	}
}

type CatalogLaunch = {
	agent: string;
	model?: string;
	effort?: string;
	surface?: "chat" | "terminal";
};

export async function primeLaunchCatalog(
	db: HostDb,
	launch: CatalogLaunch & { workspaceId?: string; projectId?: string },
): Promise<void> {
	if (!launch.model || !launch.effort) return;
	const config = resolveHostAgentConfig(db, launch.agent);
	if (!config || hasTerminalCatalog(db, config.id)) return;
	if (
		launch.surface === "chat" &&
		acpHarnessForPreset(chatLaunchPresetId(config))
	)
		return;
	const presetId = resolveAgentLaunchPresetId(config.presetId, config.command);
	const via = getAgentModelListing(presetId)?.via;
	if (via !== "cli" && via !== "codex-app-server") return;
	await discoverAgentModels(db, {
		agent: launch.agent,
		surface: "terminal",
		workspaceId: launch.workspaceId,
		projectId: launch.projectId,
	});
}

/** Prime each distinct agent of a request once, however many launches name it. */
export async function primeLaunchCatalogs(
	db: HostDb,
	launches: readonly CatalogLaunch[],
	scope: { workspaceId?: string; projectId?: string } = {},
): Promise<void> {
	const distinct = new Map<string, CatalogLaunch>();
	for (const launch of launches) {
		if (!launch.model || !launch.effort) continue;
		const key = `${launch.agent}\n${launch.surface ?? ""}`;
		if (!distinct.has(key)) distinct.set(key, launch);
	}
	await Promise.all(
		[...distinct.values()].map((launch) =>
			primeLaunchCatalog(db, { ...launch, ...scope }),
		),
	);
}
