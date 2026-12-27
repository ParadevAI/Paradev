import { getPluginByName } from "@superset/shared/plugins";
import type { ComponentProps } from "react";
import {
	usePluginAccess,
	useTranscriptPlugins,
} from "../../providers/TranscriptPluginsProvider";
import { PluginAccessNotice } from "../PluginAccessNotice";
import { PluginConnectCard } from "../PluginConnectCard";

export function PluginConnectPrompt(
	props: ComponentProps<typeof PluginConnectCard>,
) {
	const access = usePluginAccess();
	const plugins = useTranscriptPlugins();
	if (access === "self") return <PluginConnectCard {...props} />;
	const { call } = props;
	if (access === "pending" || call.permission?.recovered) return null;
	const plugin = call.request?.plugin ?? call.server;
	const displayName =
		plugins.find((entry) => entry.name === plugin)?.displayName ??
		getPluginByName(plugin)?.interface.displayName ??
		call.request?.connectorLabel ??
		plugin;
	return (
		<PluginAccessNotice
			plugin={plugin}
			displayName={displayName}
			reason="owner"
		/>
	);
}
