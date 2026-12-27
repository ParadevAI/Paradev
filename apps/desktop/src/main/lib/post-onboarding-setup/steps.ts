import {
	serializePluginChange,
	setupAgentIntegrations,
	writeSharedDisabledAgentIds,
	writeSharedDisabledSkillIds,
} from "@superset/agent-setup";
import { settings } from "@superset/local-db";
import { requestAppleEventsAccess } from "../apple-events-permission";
import { localDb } from "../local-db";
import { requestLocalNetworkAccess } from "../local-network-permission";
import { registerWithMacOSNotificationCenter } from "../notification-center-registration";
import { syncInstalledPluginMcpServers } from "../plugin-installs";
import type { SetupStep } from "./run-steps-once";

function setupAgentIntegrationsFromSettings() {
	const settingsRow = localDb.select().from(settings).get();
	const disabledAgentIds = settingsRow?.disabledAgentHooks ?? [];
	const disabledSkillIds = settingsRow?.disabledSkills ?? [];
	// CLI-launched host-services read these mirrors, not the desktop's settings.
	writeSharedDisabledAgentIds(disabledAgentIds);
	writeSharedDisabledSkillIds(disabledSkillIds);
	setupAgentIntegrations({ disabledAgentIds, disabledSkillIds });
}

export const POST_ONBOARDING_STEPS: readonly SetupStep[] = [
	["notification-center", registerWithMacOSNotificationCenter],
	["apple-events", requestAppleEventsAccess],
	["local-network", requestLocalNetworkAccess],
	["agent-integrations", setupAgentIntegrationsFromSettings],
	[
		"plugin-mcp-servers",
		() => serializePluginChange(async () => syncInstalledPluginMcpServers()),
	],
];
