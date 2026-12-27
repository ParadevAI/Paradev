import type { SelectConnection } from "@superset/db/schema";
import { getBrowserApiUrl } from "@superset/shared/browser-api-url";
import { waitUntil } from "@vercel/functions";
import { env } from "../env";
import { isI18nErrorCause } from "../i18n-error";
import {
	type CloudCreateOrigin,
	cloudCreateOrigin,
} from "../router/cloud-workspace/activation";
import type { TRPCContext } from "../trpc";
import { posthog } from "./analytics";

export type PluginToolOutcome =
	| "ok"
	| "needs_auth"
	| "credential_rejected"
	| "proxy_error"
	| "vendor_error"
	| "tool_error"
	| "cancelled";

const INSTALL_FAILURE_REASONS = new Map([
	["serverError.plugins.unknownPlugin", "unknown_plugin"],
	[
		"serverError.plugins.marketplaceNotResolvable",
		"marketplace_not_resolvable",
	],
	["serverError.plugins.notInstalled", "not_installed"],
	["serverError.plugins.ambiguousPlugin", "ambiguous_plugin"],
	["serverError.plugins.managedByOrganization", "managed_by_organization"],
]);

export function pluginFailureReason(error: unknown): string {
	const cause = (error as { cause?: unknown } | null)?.cause;
	return (
		(isI18nErrorCause(cause) && INSTALL_FAILURE_REASONS.get(cause.i18nKey)) ||
		"other"
	);
}

export function sendPluginEvent({
	userId,
	organizationId,
	event,
	properties,
}: {
	userId: string;
	organizationId: string | null;
	event: string;
	properties: Record<string, unknown>;
}): void {
	try {
		posthog.capture({
			distinctId: userId,
			event,
			properties: { source: "api", ...properties },
			...(organizationId ? { groups: { organization: organizationId } } : {}),
		});
		waitUntil(posthog.flush().catch(() => {}));
	} catch (error) {
		console.error(`[plugins] could not send ${event} to analytics`, error);
	}
}

type ProcedureContext = Pick<
	TRPCContext,
	"client" | "agentCaller" | "sandboxCaller"
>;

export function pluginActivationTracking(
	ctx: ProcedureContext,
	{ userId, organizationId }: { userId: string; organizationId: string | null },
) {
	const send = !ctx.client?.telemetryOff;
	const origin: CloudCreateOrigin = cloudCreateOrigin(ctx, {
		fromOnboarding: false,
		move: false,
	});
	const capture = (event: string, properties: Record<string, unknown>) => {
		if (!send) return;
		sendPluginEvent({
			userId,
			organizationId,
			event,
			properties: {
				trigger: origin.trigger,
				surface: origin.surface,
				...properties,
			},
		});
	};

	return {
		installed(install: {
			plugin: string;
			marketplace: string;
			needsConnection: boolean;
			isUpdate: boolean;
		}) {
			capture("plugin_installed", {
				plugin: install.plugin,
				marketplace: install.marketplace,
				needs_connection: install.needsConnection,
				is_update: install.isUpdate,
			});
		},

		uninstalled(uninstall: {
			plugin: string;
			marketplace: string;
			disconnected: number;
		}) {
			capture("plugin_uninstalled", uninstall);
		},

		enabledSet(change: {
			plugin: string;
			marketplace: string;
			enabled: boolean;
		}) {
			capture(change.enabled ? "plugin_enabled" : "plugin_disabled", {
				plugin: change.plugin,
				marketplace: change.marketplace,
			});
		},

		failed(
			event: "plugin_install_failed" | "plugin_uninstall_failed",
			plugin: { plugin: string; marketplace: string | undefined },
		) {
			return (error: unknown): never => {
				capture(event, {
					plugin: plugin.plugin,
					marketplace: plugin.marketplace ?? null,
					reason: pluginFailureReason(error),
				});
				throw error;
			};
		},
	};
}

export function sendPluginConnected({
	userId,
	organizationId,
	connectionId,
	plugin,
	connector,
	authMethod,
	isReconnect,
}: {
	userId: string;
	organizationId: string;
	connectionId: string;
	plugin: string | null;
	connector: string;
	authMethod: string;
	isReconnect: boolean;
}): void {
	sendPluginEvent({
		userId,
		organizationId,
		event: "plugin_connected",
		properties: {
			connection_id: connectionId,
			plugin,
			connector,
			auth_method: authMethod,
			is_reconnect: isReconnect,
		},
	});
}

export function sendPluginConnectFailed({
	userId,
	organizationId,
	connector,
	reason,
}: {
	userId: string;
	organizationId: string;
	connector: string;
	reason: string;
}): void {
	sendPluginEvent({
		userId,
		organizationId,
		event: "plugin_connect_failed",
		properties: { connector, reason },
	});
}

export type PluginDisconnectCause =
	| "refresh_refused"
	| "no_refresh_token"
	| "client_forgotten"
	| "vendor_rejected";

export interface TokenRefusal {
	status: number;
	oauthError: string | undefined;
	description: string | undefined;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function sendPluginDisconnected(
	connection: Pick<
		SelectConnection,
		| "id"
		| "connector"
		| "connectedByUserId"
		| "organizationId"
		| "authMethod"
		| "oauthClientId"
		| "tokenExpiresAt"
		| "createdAt"
	>,
	{
		reason,
		cause,
		refusal,
	}: { reason: string; cause?: PluginDisconnectCause; refusal?: TokenRefusal },
): void {
	const now = Date.now();
	sendPluginEvent({
		userId: connection.connectedByUserId,
		organizationId: connection.organizationId,
		event: "plugin_disconnected",
		properties: {
			connection_id: connection.id,
			connector: connection.connector,
			auth_method: connection.authMethod,
			reason,
			cause: cause ?? null,
			oauth_error: refusal?.oauthError ?? null,
			oauth_error_description: refusal?.description ?? null,
			token_endpoint_status: refusal?.status ?? null,
			token_valid: connection.tokenExpiresAt
				? connection.tokenExpiresAt.getTime() > now
				: null,
			connection_age_days: Math.floor(
				(now - connection.createdAt.getTime()) / DAY_MS,
			),
			client_recorded: connection.oauthClientId !== null,
			api_host: new URL(getBrowserApiUrl(env)).host,
		},
	});
}

export type PluginToolCaller =
	| "api-key"
	| "oauth"
	| "sandbox"
	| "dev"
	| "slack"
	| "page";

export function pluginToolCallObserver(call: {
	userId: string;
	organizationId: string | null;
	plugin: string;
	marketplace: string;
	caller: PluginToolCaller;
}) {
	return (result: {
		tool: string;
		outcome: PluginToolOutcome;
		durationMs: number;
		errorCode?: string;
		connectionId?: string;
	}): void => sendPluginToolCalled({ ...call, ...result });
}

function sendPluginToolCalled({
	userId,
	organizationId,
	plugin,
	marketplace,
	tool,
	outcome,
	durationMs,
	errorCode,
	connectionId,
	caller,
}: {
	userId: string;
	organizationId: string | null;
	plugin: string;
	marketplace: string;
	tool: string;
	outcome: PluginToolOutcome;
	durationMs: number;
	errorCode?: string;
	connectionId?: string;
	caller: PluginToolCaller;
}): void {
	sendPluginEvent({
		userId,
		organizationId,
		event: "plugin_tool_called",
		properties: {
			plugin,
			marketplace,
			tool,
			outcome,
			duration_ms: durationMs,
			caller,
			...(errorCode ? { error_code: errorCode } : {}),
			...(connectionId ? { connection_id: connectionId } : {}),
			...(outcome === "ok"
				? { $set_once: { first_plugin_tool_call_at: new Date().toISOString() } }
				: {}),
		},
	});
}
