import { Trans } from "@lingui/react/macro";
import type { PluginCardRequest, PluginConnectStep } from "../../types";

interface ActionLabelProps {
	request: PluginCardRequest;
	step: PluginConnectStep;
}

export function ActionLabel({ request, step }: ActionLabelProps) {
	if (step === "turn_on") return <Trans>Turn on</Trans>;
	if (step === "install") return <Trans>Install</Trans>;
	return request.reason === "not_connected" ||
		request.reason === "not_installed" ||
		request.reason === "disabled" ? (
		<Trans>Connect</Trans>
	) : (
		<Trans>Reconnect</Trans>
	);
}
