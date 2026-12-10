import { Trans } from "@lingui/react/macro";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import type { PluginConnectPhase } from "../../types";

interface CopyProps {
	request: PluginConnectRequest;
	displayName: string;
	phase: PluginConnectPhase;
}

export function Explanation({ request, displayName, phase }: CopyProps) {
	const account = request.connectorLabel;
	if (phase === "waiting") {
		return (
			<Trans>
				Finish signing in to {account} in your browser. The agent picks up by
				itself once you're done.
			</Trans>
		);
	}
	if (phase === "connected") {
		return <Trans>The agent can use {displayName} now.</Trans>;
	}
	if (phase === "continued") {
		return <Trans>The agent picked up where it stopped.</Trans>;
	}
	switch (request.reason) {
		case "not_connected":
			if (account === displayName) {
				return (
					<Trans>
						The agent needs your {account} account for this request.
					</Trans>
				);
			}
			return (
				<Trans>
					The agent needs your {account} account to use {displayName} for this
					request.
				</Trans>
			);
		case "expired":
			return (
				<Trans>
					Your {account} connection expired. Reconnect it so the agent can keep
					going.
				</Trans>
			);
		case "rejected":
			return (
				<Trans>
					{account} no longer accepts the saved sign-in. Reconnect it so the
					agent can keep going.
				</Trans>
			);
	}
}
