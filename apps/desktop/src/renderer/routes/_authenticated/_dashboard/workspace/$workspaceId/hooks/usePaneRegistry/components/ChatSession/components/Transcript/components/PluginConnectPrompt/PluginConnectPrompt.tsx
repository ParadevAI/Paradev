import { getPluginByName } from "@superset/shared/plugins";
import type { ComponentProps } from "react";
import { useTranscriptHarness } from "../../providers/TranscriptHarnessProvider";
import {
	environmentBlocks,
	usePluginAccess,
	usePluginAllowlist,
	useTranscriptPlugins,
} from "../../providers/TranscriptPluginsProvider";
import { pluginForMcpServer } from "../../utils/pluginForMcpServer";
import { PluginAccessNotice } from "../PluginAccessNotice";
import { PluginConnectCard } from "../PluginConnectCard";
import { useConnectionProgress } from "../PluginConnectCard/hooks/useConnectionProgress";

export function PluginConnectPrompt(
	props: Omit<
		ComponentProps<typeof PluginConnectCard>,
		"progress" | "resolvedMarketplace"
	>,
) {
	const progress = useConnectionProgress();
	const access = usePluginAccess();
	const plugins = useTranscriptPlugins();
	const allowlist = usePluginAllowlist();
	const { call } = props;
	const harness = useTranscriptHarness();
	const marketplace = call.request?.marketplace;
	const installed = pluginForMcpServer(
		marketplace
			? plugins.filter((plugin) => plugin.marketplace === marketplace)
			: plugins,
		call.request?.plugin ?? call.server,
		harness,
		allowlist,
	);
	const plugin = call.request?.plugin ?? installed?.name ?? call.server;
	const blocked = environmentBlocks(
		allowlist,
		plugin,
		marketplace ?? installed?.marketplace,
	);
	if (access === "self" && !blocked)
		return (
			<PluginConnectCard
				{...props}
				progress={progress}
				resolvedMarketplace={installed?.marketplace}
			/>
		);
	const manifest = getPluginByName(plugin);
	if (!call.request && !call.permission && !installed && !manifest)
		return props.fallback;
	if (access === "pending" || call.permission?.recovered) return null;
	const displayName =
		installed?.displayName ??
		manifest?.interface.displayName ??
		call.request?.connectorLabel ??
		plugin;
	return (
		<PluginAccessNotice
			plugin={plugin}
			displayName={displayName}
			reason={blocked ? "environment_blocked" : "owner"}
		/>
	);
}
