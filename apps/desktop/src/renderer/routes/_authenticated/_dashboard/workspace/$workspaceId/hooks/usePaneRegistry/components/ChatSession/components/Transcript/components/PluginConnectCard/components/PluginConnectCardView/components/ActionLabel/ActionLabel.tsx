import { Trans } from "@lingui/react/macro";
import type { PluginCardRequest, PluginConnectStep } from "../../types";

interface ActionLabelProps {
	request: PluginCardRequest;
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
	return request.reason === "not_connected" ||
		request.reason === "not_installed" ||
		request.reason === "disabled" ? (
		<Trans>Connect {account}</Trans>
	) : (
		<Trans>Reconnect {account}</Trans>
	);
}
