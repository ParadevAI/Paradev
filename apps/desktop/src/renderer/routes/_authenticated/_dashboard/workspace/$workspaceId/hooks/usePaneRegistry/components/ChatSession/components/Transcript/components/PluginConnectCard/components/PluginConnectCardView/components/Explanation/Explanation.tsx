import { Trans } from "@lingui/react/macro";
import type { PluginCardRequest } from "../../types";

interface ExplanationProps {
	request: PluginCardRequest;
	done: boolean;
}

/** Google names a scope with a URL. */
function shortScope(scope: string): string {
	return scope.replace(/^https?:\/\/.*\/(?=.)/, "");
}

export function Explanation({ request, done }: ExplanationProps) {
	const service = request.connectorLabel;
	const account =
		request.accounts.map(({ label }) => label).join(", ") || service;
	if (done) {
		if (request.reason === "missing_permission")
			return <Trans>Reconnected</Trans>;
		return request.connector ? <Trans>Connected</Trans> : <Trans>Ready</Trans>;
	}
	switch (request.reason) {
		case "not_installed":
			return <Trans>Install it to continue</Trans>;
		case "disabled":
			return <Trans>Turned off</Trans>;
		case "not_connected":
			return <Trans>Connect your {service} account to continue</Trans>;
		case "expired":
			return <Trans>Sign-in expired for {account}</Trans>;
		case "rejected":
			return <Trans>Sign-in rejected for {account}</Trans>;
		case "missing_permission": {
			const permissions = request.scopes.map(shortScope).join(", ");
			if (request.refused)
				return permissions ? (
					<Trans>
						Still missing {permissions}. It was not granted, or your role in{" "}
						{service} does not allow it.
					</Trans>
				) : (
					<Trans>
						Still missing a permission. It was not granted, or your role in{" "}
						{service} does not allow it.
					</Trans>
				);
			return permissions ? (
				<Trans>
					{account} is missing {permissions}
				</Trans>
			) : (
				<Trans>{account} is missing a permission</Trans>
			);
		}
	}
}
