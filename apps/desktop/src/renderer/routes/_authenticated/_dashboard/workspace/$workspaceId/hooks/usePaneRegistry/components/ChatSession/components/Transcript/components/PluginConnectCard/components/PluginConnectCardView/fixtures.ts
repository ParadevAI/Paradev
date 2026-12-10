import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";

const LINEAR_CONNECT_URL =
	"https://api.paradev.sh/api/connectors/linear/connect?method=oauth2";
const GOOGLE_CONNECT_URL =
	"https://api.paradev.sh/api/connectors/google/connect?method=oauth2";

export const NOT_CONNECTED: PluginConnectRequest = {
	plugin: "linear",
	connector: "linear",
	connectorLabel: "Linear",
	connectUrl: LINEAR_CONNECT_URL,
	reason: "not_connected",
	accounts: [],
};

export const EXPIRED_ACCOUNTS: PluginConnectRequest = {
	plugin: "gmail",
	connector: "google",
	connectorLabel: "Google",
	connectUrl: GOOGLE_CONNECT_URL,
	reason: "expired",
	accounts: [
		{ label: "maya@acme.dev", connectUrl: GOOGLE_CONNECT_URL },
		{ label: "maya.personal@gmail.com", connectUrl: GOOGLE_CONNECT_URL },
	],
};

export const REJECTED: PluginConnectRequest = {
	plugin: "slack",
	connector: "slack",
	connectorLabel: "Slack",
	connectUrl: null,
	reason: "rejected",
	accounts: [{ label: "Acme workspace", connectUrl: null }],
};

export const LONG_LABELS: PluginConnectRequest = {
	...EXPIRED_ACCOUNTS,
	connectorLabel: "Google Workspace for Acme Platform Engineering",
	accounts: [
		{
			label:
				"maya.okonkwo-hernandez.platform-engineering-oncall@acme-platform-engineering.dev",
			connectUrl: GOOGLE_CONNECT_URL,
		},
	],
};

export const NOT_INSTALLED: PluginConnectRequest = {
	plugin: "linear",
	marketplace: "superset",
	connector: "linear",
	connectorLabel: "Linear",
	connectUrl: null,
	reason: "not_installed",
	accounts: [],
};

export const DISABLED: PluginConnectRequest = {
	plugin: "sentry",
	marketplace: "superset",
	connector: null,
	connectorLabel: "Sentry",
	connectUrl: null,
	reason: "disabled",
	accounts: [],
};
