import { mcpServerOf } from "@superset/chat/core";
import type { ToolCall } from "@superset/chat/protocol";
import {
	type PluginConnectRequest,
	readPluginConnectRequest,
} from "@superset/shared/plugins/connect-request";
import type { PluginPermissionFailure } from "../pluginPermissionFailures";

const PARADEV_SERVERS: ReadonlySet<string> = new Set(["paradev", "superset"]);

export interface PluginConnectCall {
	server: string;
	request: PluginConnectRequest | null;
	/** The call failed because the plugin's login lacks a permission. */
	permission?: PluginPermissionFailure;
}

function jsonText(item: ToolCall): unknown {
	const [content, ...rest] = item.content;
	if (rest.length > 0 || content?.type !== "text") return null;
	try {
		return JSON.parse(content.text);
	} catch {
		return null;
	}
}

type PluginRecovery =
	| { kind: "admin_disabled"; connectorId: string }
	| { kind: "environment_blocked" }
	| { kind: "chatgpt"; url: string; connectorId: string }
	| { kind: "account_not_linked" }
	| { kind: "settings"; plugin: string };

interface PluginResult {
	structuredContent?: unknown;
	error?: unknown;
	_meta?: {
		_codex_apps?: {
			connector_auth_failure?: {
				is_auth_failure?: unknown;
				auth_reason?: unknown;
				connector_id?: unknown;
				install_url?: unknown;
			};
		};
		"sh.superset/error"?: { source?: unknown; code?: unknown };
	};
}

function environmentBlocked(item: ToolCall) {
	if (item.status !== "failed") return false;
	const result = item.rawOutput as PluginResult | undefined;
	const body =
		result?.structuredContent ?? (result?.error ? result : jsonText(item));
	if (!body || typeof body !== "object" || !("error" in body)) return false;
	const error = body.error;
	return (
		error !== null &&
		typeof error === "object" &&
		"code" in error &&
		error.code === "PLUGIN_NOT_ALLOWED"
	);
}

export function pluginRecovery(
	item: ToolCall,
	pluginName?: string,
): PluginRecovery | null {
	if (item.status !== "failed") return null;
	const server = mcpServerOf(item);
	if (!server) return null;
	if (server.name !== "codex_apps" && environmentBlocked(item))
		return { kind: "environment_blocked" };
	if (server.tool === "authenticate") return null;
	const result = item.rawOutput as PluginResult | undefined;
	const meta = result?._meta;
	if (server.name === "codex_apps") {
		const auth = meta?._codex_apps?.connector_auth_failure;
		const id = auth?.connector_id;
		if (
			auth?.is_auth_failure !== true ||
			typeof id !== "string" ||
			!/^asdk_app_[0-9a-f]{32}$/.test(id)
		)
			return null;
		if (auth.auth_reason === "disabled_by_admin")
			return { kind: "admin_disabled", connectorId: id };
		if (auth.auth_reason !== "reauthentication_required") return null;
		const url = `https://chatgpt.com/plugins/plugin_${id}`;
		return auth.install_url === url
			? { kind: "chatgpt", url, connectorId: id }
			: null;
	}
	const tag = meta?.["sh.superset/error"];
	if (
		pluginName &&
		tag?.source === "auth" &&
		(tag.code === "needs_auth" || tag.code === "credential_rejected")
	)
		return { kind: "settings", plugin: pluginName };

	const body = result?.structuredContent ?? jsonText(item);
	if (
		body &&
		typeof body === "object" &&
		"error" in body &&
		body.error === "account_not_linked"
	)
		return { kind: "account_not_linked" };
	return null;
}

export function pluginConnectCall(item: ToolCall): PluginConnectCall | null {
	if (item.status === "running") return null;
	const tool = mcpServerOf(item);
	const raw = item.rawOutput as { structuredContent?: unknown } | undefined;
	if (
		tool &&
		PARADEV_SERVERS.has(tool.name) &&
		tool.tool === "plugins_request_connection"
	) {
		const request =
			readPluginConnectRequest(raw?.structuredContent) ??
			readPluginConnectRequest(raw) ??
			readPluginConnectRequest(jsonText(item));
		return request ? { server: request.plugin, request } : null;
	}
	if (tool?.tool !== "authenticate" || environmentBlocked(item)) return null;
	return {
		server: tool.name,
		request:
			readPluginConnectRequest(raw?.structuredContent) ??
			readPluginConnectRequest(raw),
	};
}
