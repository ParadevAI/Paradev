import { getPluginByName } from "@superset/shared/plugins";
import type { ComponentProps } from "react";
import {
	environmentBlocks,
	usePluginAccess,
	usePluginAllowlist,
	useTranscriptPlugins,
} from "../../providers/TranscriptPluginsProvider";
import { PluginAccessNotice } from "../PluginAccessNotice";
import { PluginConnectCard } from "../PluginConnectCard";

export function PluginConnectPrompt(
	props: ComponentProps<typeof PluginConnectCard>,
) {
	const access = usePluginAccess();
	const plugins = useTranscriptPlugins();
	const allowlist = usePluginAllowlist();
	const { call } = props;
	const plugin = call.request?.plugin ?? call.server;
	const blocked = environmentBlocks(
		allowlist,
		plugin,
		call.request?.marketplace,
	);
	if (access === "self" && !blocked) return <PluginConnectCard {...props} />;
	if (access === "pending" || call.permission?.recovered) return null;
	const displayName =
		plugins.find((entry) => entry.name === plugin)?.displayName ??
		getPluginByName(plugin)?.interface.displayName ??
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
