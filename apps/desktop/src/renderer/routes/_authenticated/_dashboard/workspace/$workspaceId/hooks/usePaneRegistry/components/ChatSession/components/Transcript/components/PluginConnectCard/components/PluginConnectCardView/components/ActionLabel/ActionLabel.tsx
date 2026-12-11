import { Trans } from "@lingui/react/macro";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import type { PluginConnectStep } from "../../types";

interface ActionLabelProps {
	request: PluginConnectRequest;
	displayName: string;
	account: string;
	step: PluginConnectStep;
}

export function ActionLabel({
	request,
	displayName,
	account,
	step,
}: ActionLabelProps) {
	if (step === "turn_on") return <Trans>Turn on {displayName}</Trans>;
	if (step === "install") {
		return request.connector ? (
			<Trans>Install and connect</Trans>
		) : (
			<Trans>Install {displayName}</Trans>
		);
	}
	return request.reason === "expired" || request.reason === "rejected" ? (
		<Trans>Reconnect {account}</Trans>
	) : (
		<Trans>Connect {account}</Trans>
	);
}
