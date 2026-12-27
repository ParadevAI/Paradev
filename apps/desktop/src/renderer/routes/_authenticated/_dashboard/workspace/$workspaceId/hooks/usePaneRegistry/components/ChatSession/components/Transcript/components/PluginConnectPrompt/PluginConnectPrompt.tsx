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

export function PluginConnectPrompt(
	props: ComponentProps<typeof PluginConnectCard>,
) {
	const access = usePluginAccess();
	const plugins = useTranscriptPlugins();
	const allowlist = usePluginAllowlist();
	const { call } = props;
	const harness = useTranscriptHarness();
	const installed = pluginForMcpServer(
		plugins,
		call.request?.plugin ?? call.server,
		harness,
	);
	const plugin = call.request?.plugin ?? installed?.name ?? call.server;
	const blocked = environmentBlocks(
		allowlist,
		plugin,
		call.request?.marketplace ?? installed?.marketplace,
	);
	if (access === "self" && !blocked) return <PluginConnectCard {...props} />;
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
