import { Trans } from "@lingui/react/macro";
import type {
	PluginCardRequest,
	PluginConnectPhase,
	PluginConnectStep,
} from "../../types";

interface CopyProps {
	request: PluginCardRequest;
	displayName: string;
	phase: PluginConnectPhase;
	step: PluginConnectStep;
}

export function Explanation({ request, displayName, phase, step }: CopyProps) {
	const account = request.connectorLabel;
	if (phase === "waiting") {
		if (step === "turn_on") return <Trans>Turning on {displayName}</Trans>;
		if (step === "install") return <Trans>Installing {displayName}</Trans>;
		return (
			<Trans>
				Finish signing in to {account} in your browser. The agent picks up by
				itself once you're done.
			</Trans>
		);
	}
	if (phase === "connected") {
		if (request.reason === "missing_permission")
			return (
				<Trans>
					Your {account} account was reconnected after this error. The agent can
					try again.
				</Trans>
			);
		return <Trans>The agent can use {displayName} now.</Trans>;
	}
	if (phase === "continued") {
		return <Trans>The agent picked up where it stopped.</Trans>;
	}
	switch (request.reason) {
		case "not_installed":
			return request.connector ? (
				<Trans>
					The agent can do this with {displayName}. Install it and connect your{" "}
					{account} account.
				</Trans>
			) : (
				<Trans>
					The agent can do this with {displayName}. Install it to continue.
				</Trans>
			);
		case "disabled":
			return (
				<Trans>
					{displayName} is turned off. Turn it on so the agent can use it.
				</Trans>
			);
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
		case "missing_permission":
			return request.refused ? (
				<Trans>
					You reconnected {account}, but the permission is still missing. Your
					role there may not allow it. Ask an admin there for access, then
					reconnect.
				</Trans>
			) : (
				<Trans>
					Your {account} connection works, but it lacks a permission the agent
					needs. Reconnect it and approve the access {account} asks for.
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
