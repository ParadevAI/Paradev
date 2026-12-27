import fs from "node:fs";
import {
	runSetupAction,
	setupAgentCapabilities,
	setupSingleAgent,
	teardownSingleAgent,
} from "./agent-setup";
import { resolveDisabledAgentIds } from "./disabled-agent-hooks";
import { resolveDisabledSkillIds } from "./disabled-skills";
import {
	getBashDir,
	getBinDir,
	getHooksDir,
	getOpenCodePluginDir,
	getZshDir,
} from "./paths";
import {
	createBashWrapper,
	createZshWrapper,
	getCommandShellArgs,
	getShellArgs,
	getShellEnv,
} from "./shell-wrappers";

/**
 * Provisions everything Superset manages in the user's environment for the
 * supported terminal agents: lifecycle hooks, binary wrappers, shell
 * integration, and the managed skills plugin. Agents in
 * `options.disabledAgentIds` get their global-config footprint removed
 * instead. Runs on every host that serves terminals — the Electron main
 * process and the standalone (CLI-launched) host-service alike.
 *
 * Callers without their own settings store (headless hosts) omit
 * `disabledAgentIds`/`disabledSkillIds`; the shared ~/.paradev mirror files
 * (agent-hooks.json, disabled-skills.json) and their SUPERSET_DISABLED_*
 * env overrides apply instead, so a machine running both the desktop and CLI
 * hosts converges on one disable set.
 */
export function setupAgentIntegrations(
	options: {
		disabledAgentIds?: readonly string[];
		disabledSkillIds?: readonly string[];
	} = {},
): void {
	console.log("[agent-setup] Provisioning agent integrations...");
	const disabledAgentIds = resolveDisabledAgentIds(options.disabledAgentIds);
	const disabledSkillIds = resolveDisabledSkillIds(options.disabledSkillIds);

	fs.mkdirSync(getBinDir(), { recursive: true });
	fs.mkdirSync(getHooksDir(), { recursive: true });
	fs.mkdirSync(getOpenCodePluginDir(), { recursive: true });

	setupAgentCapabilities({ disabledAgentIds, disabledSkillIds });
	setupShellWrappers();

	console.log("[agent-setup] Agent integrations provisioned");
}

/** Writes the terminal shell wrappers, which live only under the app home. */
export function setupShellWrappers(): void {
	runSetupAction("zsh-wrapper", () => {
		fs.mkdirSync(getZshDir(), { recursive: true });
		createZshWrapper();
	});
	runSetupAction("bash-wrapper", () => {
		fs.mkdirSync(getBashDir(), { recursive: true });
		createBashWrapper();
	});
}

export { setupSingleAgent, teardownSingleAgent };

export {
	ensureClaudeManagedHooksAt,
	ensureCodexManagedHooksAt,
} from "./agent-wrappers-claude-codex-opencode";
export { resolveAmbientCodexHome } from "./ambient-config-dirs";
export {
	type ProfileProvisionReport,
	provisionClaudeProfile,
	provisionCodexProfile,
} from "./provider-profiles";

export { getCommandShellArgs, getShellArgs, getShellEnv };

export {
	type AgentBinary,
	isExecutableFile,
	isWrapperBinDir,
	meetsMinVersion,
	parseAgentVersion,
	resolveAgentBinary,
} from "./agent-binary";
export { getWrapperPath } from "./agent-wrappers-common";
export {
	getAgentSetupTemplatesDir,
	getBundledMarketplaceDir,
	setAgentSetupTemplatesDir,
} from "./config";
export {
	readSharedDisabledAgentIds,
	writeSharedDisabledAgentIds,
} from "./disabled-agent-hooks";
export {
	readSharedDisabledSkillIds,
	resolveDisabledSkillIds,
	writeSharedDisabledSkillIds,
} from "./disabled-skills";
export {
	adoptInstalledPlugins,
	type EnabledPlugin,
	findInstalledTree,
	type InstalledPluginEntry,
	installedPluginsFilePath,
	readEnabledPlugins,
	readInstalledPluginSources,
	readInstalledVersions,
	writeInstalledPlugins,
} from "./installed-plugins";
export {
	isManagedCodingAgent,
	type ManagedCodingAgent,
	managedAgentBinaryPath,
} from "./managed-agent-binaries";
export {
	hashMcpServerValue,
	readExternallyConfiguredMcpServers,
	type SyncManagedMcpServersOptions,
	syncManagedMcpServers,
} from "./managed-mcp-servers";
export {
	createManagedSkills,
	type PluginSkillSource,
} from "./managed-skills";
export { getBinDir, resolveAppHomeDir } from "./paths";
export {
	assertSafePluginSegment,
	isSafePluginSegment,
	pluginCacheDir,
	pluginCachePath,
	writePluginTree,
} from "./plugin-cache";
export { serializePluginChange } from "./plugin-changes";
export { mcpHeadersHelperCommand } from "./plugin-connections";
export { PluginError, type PluginErrorCode } from "./plugin-error";
export {
	type InstalledPluginIcon,
	readInstalledPluginIcons,
} from "./plugin-icon";
export {
	type AvailablePlugin,
	availablePlugins,
	type ChangedPlugin,
	ensureDefaultMarketplace,
	findAvailablePlugin,
	type InstallMarketplaceResult,
	type InstallPluginOptions,
	type InstallPluginResult,
	installMarketplace,
	installPlugin,
	ledgerWithPlugin,
	listAvailable,
	listSkills,
	type PluginRecord,
	parseMarketplaceSource,
	recordPlugin,
	refreshMarketplaces,
	removePlugin,
	restorePluginTrees,
	type SkillEntry,
	type SyncResult,
	setPluginEnabled,
	syncPlugins,
} from "./plugin-install";
export {
	assertSafeSegment,
	MARKETPLACE_FILE,
	type Marketplace,
	type MarketplaceEntry,
	releaseTag,
} from "./plugin-marketplace";
export { syncPluginMcpServers } from "./plugin-mcp-servers";
export {
	forgetOrganizationPlugins,
	installOrganizationPlugin,
	type OrganizationPluginApi,
	reconcileOrganizationPlugins,
} from "./plugin-organization";
export {
	findInstalled,
	type KnownMarketplace,
	type MarketplaceSource,
	marketplaceManifest,
	marketplacesDir,
	pluginsRoot,
	readInstalledPlugins,
	readKnownMarketplaces,
	skillsRoot,
	writeKnownMarketplaces,
} from "./plugin-state";
export { hasProviderOverride } from "./provider-overrides";
export {
	type McpReconcileReport,
	reconcileMcpServers,
} from "./reconcile-mcp-servers";
export {
	resolveWriteTarget,
	writeFileIfChanged,
} from "./write-file-if-changed";
