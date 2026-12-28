import { Trans } from "@lingui/react/macro";
import { PluginActionCard } from "../PluginActionCard";

export function PluginAccessNotice({
	plugin,
	displayName,
	reason,
}: {
	plugin: string;
	displayName: string;
	reason: "owner" | "admin_disabled" | "environment_blocked";
}) {
	return (
		<PluginActionCard
			plugin={plugin}
			displayName={displayName}
			description={
				reason === "owner" ? (
					<Trans>Ask the workspace owner to manage this connection.</Trans>
				) : reason === "admin_disabled" ? (
					<Trans>Your admin disabled this app. Ask them to enable it.</Trans>
				) : (
					<Trans>
						This environment blocks this plugin. Check the environment settings.
					</Trans>
				)
			}
		/>
	);
}
