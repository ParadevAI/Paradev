import { Trans } from "@lingui/react/macro";
import type { PluginCardRequest, PluginConnectPhase } from "../../types";

interface CopyProps {
	request: PluginCardRequest;
	displayName: string;
	phase: PluginConnectPhase;
}

export function Headline({ request, displayName, phase }: CopyProps) {
	if (phase === "connected" || phase === "continued") {
		if (request.reason === "missing_permission")
			return <Trans>{displayName} is reconnected</Trans>;
		return request.connector ? (
			<Trans>{displayName} is connected</Trans>
		) : (
			<Trans>{displayName} is ready</Trans>
		);
	}
	switch (request.reason) {
		case "not_installed":
			return <Trans>Add {displayName}</Trans>;
		case "disabled":
			return <Trans>Turn on {displayName}</Trans>;
		case "not_connected":
			return <Trans>Connect {displayName}</Trans>;
		case "missing_permission":
			return request.refused ? (
				<Trans>{displayName} still needs more access</Trans>
			) : (
				<Trans>{displayName} needs more access</Trans>
			);
		default:
			return <Trans>Reconnect {displayName}</Trans>;
	}
}
