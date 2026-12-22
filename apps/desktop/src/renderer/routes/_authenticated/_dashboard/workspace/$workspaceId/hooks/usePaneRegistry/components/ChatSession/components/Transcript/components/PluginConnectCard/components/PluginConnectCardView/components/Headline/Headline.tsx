import { Trans } from "@lingui/react/macro";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import type { PluginConnectPhase } from "../../types";

interface CopyProps {
	request: PluginConnectRequest;
	displayName: string;
	phase: PluginConnectPhase;
}

export function Headline({ request, displayName, phase }: CopyProps) {
	if (phase === "connected" || phase === "continued") {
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
		default:
			return <Trans>Reconnect {displayName}</Trans>;
	}
}
