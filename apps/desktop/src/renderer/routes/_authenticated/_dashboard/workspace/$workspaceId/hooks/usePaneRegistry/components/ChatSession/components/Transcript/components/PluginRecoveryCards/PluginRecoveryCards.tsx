import { Trans } from "@lingui/react/macro";
import { mcpServerOf } from "@superset/chat/core";
import type { ToolCall } from "@superset/chat/protocol";
import { getPluginByName } from "@superset/shared/plugins";
import { Button } from "@superset/ui/button";
import { Link } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import { useTranscriptHarness } from "../../providers/TranscriptHarnessProvider";
import {
	environmentBlocks,
	useAppRecovery,
	usePluginAccess,
	usePluginAllowlist,
	useTranscriptPlugins,
} from "../../providers/TranscriptPluginsProvider";
import { pluginRecovery } from "../../utils/pluginConnectCall";
import {
	codexAppTool,
	pluginForMcpServer,
	pluginForTool,
} from "../../utils/pluginForMcpServer";
import { PluginAccessNotice } from "../PluginAccessNotice";
import { PluginActionCard } from "../PluginActionCard";

export function PluginRecoveryCards({ items }: { items: readonly ToolCall[] }) {
	const access = usePluginAccess();
	const { email, successes, dismissed, dismiss } = useAppRecovery();
	const plugins = useTranscriptPlugins();
	const allowlist = usePluginAllowlist();
	const harness = useTranscriptHarness();
	function dismissConnector(connectorId: string) {
		const ids = items.flatMap((item) => {
			const failure = pluginRecovery(item);
			return failure?.kind === "chatgpt" && failure.connectorId === connectorId
				? [item.id]
				: [];
		});
		dismiss(ids);
	}

	const pendingApps = items.some(
		(item) => item.bodyOmitted && mcpServerOf(item)?.name === "codex_apps",
	);
	const cards = new Map<string, ReactNode>();
	const blocked = new Set<string>();
	for (const item of items) {
		if (item.status !== "failed") continue;
		const server = mcpServerOf(item);
		if (!server) continue;
		const app = server.name === "codex_apps";
		const installed = app
			? undefined
			: pluginForMcpServer(plugins, server.name, harness, allowlist);
		const plugin = app
			? pluginForTool(plugins, server, harness)?.name
			: installed?.name;
		const denied =
			plugin &&
			server.name !== "codex_apps" &&
			environmentBlocks(allowlist, plugin, installed?.marketplace);
		const recovery = denied
			? { kind: "environment_blocked" as const }
			: pluginRecovery(item, plugin);
		if (!recovery) continue;
		const name =
			plugin ?? (server.name === "codex_apps" ? "ChatGPT" : server.name);
		const displayName =
			installed?.displayName ??
			getPluginByName(name)?.interface.displayName ??
			name;
		const isPolicy =
			recovery.kind === "admin_disabled" ||
			recovery.kind === "environment_blocked";
		const needsOwner =
			access === "owner" && recovery.kind !== "account_not_linked";
		const identity = installed?.marketplace
			? `${name}@${installed.marketplace}`
			: name;
		const key =
			"connectorId" in recovery
				? `app:${recovery.connectorId}`
				: needsOwner || isPolicy
					? `plugin:${identity}`
					: `${recovery.kind}:${identity}`;
		if (blocked.has(key)) continue;
		if (recovery.kind === "chatgpt") {
			const appName = codexAppTool(server)?.app;
			const workedAt = appName && successes?.get(appName);
			if (workedAt && workedAt > (item.completedAtMs ?? item.startedAtMs))
				continue;
			if (dismissed.has(item.id)) continue;
		}
		if (isPolicy || needsOwner) {
			if (isPolicy) blocked.add(key);
			cards.set(
				key,
				<PluginAccessNotice
					key={key}
					plugin={name}
					displayName={displayName}
					reason={isPolicy ? recovery.kind : "owner"}
				/>,
			);
			continue;
		}
		if (
			access === "pending" ||
			cards.has(key) ||
			(pendingApps && recovery.kind === "chatgpt")
		)
			continue;
		cards.set(
			key,
			<PluginActionCard
				key={key}
				plugin={name}
				displayName={displayName}
				description={
					recovery.kind === "account_not_linked" ? (
						<Trans>The tool reported an unlinked account.</Trans>
					) : recovery.kind === "chatgpt" && email ? (
						<Trans>Use {email} in ChatGPT</Trans>
					) : (
						<Trans>Reconnect required</Trans>
					)
				}
				actions={
					recovery.kind === "chatgpt" ? (
						<>
							<Button
								size="sm"
								variant="ghost"
								onClick={() => dismissConnector(recovery.connectorId)}
							>
								<Trans>Not now</Trans>
							</Button>
							<Button asChild size="sm">
								<a
									href={recovery.url}
									target="_blank"
									rel="noopener noreferrer"
								>
									<Trans>Reconnect in ChatGPT</Trans>
									<ExternalLink />
								</a>
							</Button>
						</>
					) : recovery.kind === "settings" ? (
						<Button asChild size="sm">
							<Link
								to="/plugins/$pluginName"
								params={{ pluginName: recovery.plugin }}
								search={{ marketplace: installed?.marketplace }}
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
