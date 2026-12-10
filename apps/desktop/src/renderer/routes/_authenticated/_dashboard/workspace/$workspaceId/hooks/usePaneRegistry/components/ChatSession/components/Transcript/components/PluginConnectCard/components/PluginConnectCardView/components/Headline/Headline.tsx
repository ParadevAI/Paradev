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
		return <Trans>{displayName} is connected</Trans>;
	}
	if (request.reason === "not_connected") {
		return <Trans>Connect {displayName}</Trans>;
	}
	return <Trans>Reconnect {displayName}</Trans>;
}
