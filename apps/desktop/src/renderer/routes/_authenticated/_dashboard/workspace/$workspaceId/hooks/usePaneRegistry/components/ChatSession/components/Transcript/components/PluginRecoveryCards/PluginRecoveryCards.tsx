import { Trans } from "@lingui/react/macro";
import { mcpServerOf } from "@superset/chat/core";
import type { ToolCall } from "@superset/chat/protocol";
import { getPluginByName } from "@superset/shared/plugins";
import { Button } from "@superset/ui/button";
import { Link } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import { useTranscriptHarness } from "../../providers/TranscriptHarnessProvider";
import { useTranscriptPlugins } from "../../providers/TranscriptPluginsProvider";
import { pluginRecovery } from "../../utils/pluginConnectCall";
import { pluginForTool } from "../../utils/pluginForMcpServer";
import { PluginActionCard } from "../PluginActionCard";

export function PluginRecoveryCards({ items }: { items: readonly ToolCall[] }) {
	const plugins = useTranscriptPlugins();
	const harness = useTranscriptHarness();
	const cards = new Map<string, ReactNode>();
	for (const item of items) {
		if (item.status !== "failed") continue;
		const server = mcpServerOf(item);
		if (!server) continue;
		const plugin = pluginForTool(plugins, server, harness)?.name;
		const recovery = pluginRecovery(item, plugin);
		if (!recovery) continue;
		const name =
			plugin ?? (recovery.kind === "chatgpt" ? "ChatGPT" : server.name);
		const key =
			recovery.kind === "chatgpt" ? recovery.url : `${recovery.kind}:${name}`;
		if (cards.has(key)) continue;
		const displayName =
			plugins.find((entry) => entry.name === name)?.displayName ??
			getPluginByName(name)?.interface.displayName ??
			name;
		cards.set(
			key,
			<PluginActionCard
				key={key}
				plugin={name}
				displayName={displayName}
				description={
					recovery.kind === "account_not_linked" ? (
						<Trans>Ask the agent to link the missing account.</Trans>
					) : (
						<Trans>Reconnect required</Trans>
					)
				}
				actions={
					recovery.kind === "chatgpt" ? (
						<Button asChild size="sm">
							<a href={recovery.url} target="_blank" rel="noopener noreferrer">
								<Trans>Reconnect in ChatGPT</Trans>
								<ExternalLink />
							</a>
						</Button>
					) : recovery.kind === "settings" ? (
						<Button asChild size="sm">
							<Link
								to="/plugins/$pluginName"
								params={{ pluginName: recovery.plugin }}
							>
								<Trans>Plugin settings</Trans>
							</Link>
						</Button>
					) : null
				}
			/>,
		);
	}
	return cards.size ? (
		<div className="my-1.5 flex min-w-0 flex-col gap-2">
			{[...cards.values()]}
		</div>
	) : null;
}
