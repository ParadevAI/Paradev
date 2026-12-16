import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
	type CallToolResult,
	ErrorCode,
	McpError,
} from "@modelcontextprotocol/sdk/types.js";
import type { PluginToolOutcome } from "../../../lib/plugin-activation";

export const ERROR_META_KEY = "sh.superset/error";

export type ErrorSource = "proxy" | "vendor" | "tool" | "auth";

const SOURCE_OUTCOMES: Record<ErrorSource, PluginToolOutcome> = {
	proxy: "proxy_error",
	vendor: "vendor_error",
	tool: "tool_error",
	auth: "needs_auth",
};

export type AuthErrorCode = "needs_auth" | "credential_rejected";

const NO_ANSWER = new Set<number>([
	ErrorCode.RequestTimeout,
	ErrorCode.ConnectionClosed,
]);

const JSON_RPC_ERROR = /"error"\s*:\s*\{[^}]*"code"\s*:\s*-?\d+/;

export function thrownOutcome(error: unknown): PluginToolOutcome {
	if (error instanceof McpError)
		return NO_ANSWER.has(error.code) ? "proxy_error" : "vendor_error";
	if (error instanceof StreamableHTTPError) {
		if ((error.code ?? 0) >= 500) return "vendor_error";
		if (JSON_RPC_ERROR.test(error.message)) return "vendor_error";
	}
	return "proxy_error";
}

export function resultOutcome(result: CallToolResult): PluginToolOutcome {
	const tagged = proxyError(result);
	if (tagged?.source === "auth" && tagged.code === "credential_rejected")
		return "credential_rejected";
	if (tagged) return SOURCE_OUTCOMES[tagged.source];
	return result.isError ? "tool_error" : "ok";
}

export function resultErrorCode(result: CallToolResult): string | undefined {
	const tagged = proxyError(result)?.code;
	if (tagged) return tagged;
	if (!result.isError) return undefined;
	const code = (
		result.structuredContent as { error_code?: unknown } | undefined
	)?.error_code;
	return typeof code === "string" ? code : undefined;
}

export function taggedErrorResult(
	text: string,
	source: ErrorSource,
	code: string,
): CallToolResult {
	return {
		isError: true,
		content: [{ type: "text" as const, text }],
		_meta: { [ERROR_META_KEY]: { source, code } },
	};
}

function proxyError(
	result: CallToolResult,
): { source: ErrorSource; code: string } | null {
	const meta = result._meta?.[ERROR_META_KEY] as
		| { source?: unknown; code?: unknown }
		| undefined;
	if (!meta || typeof meta.code !== "string") return null;
	if (typeof meta.source !== "string" || !(meta.source in SOURCE_OUTCOMES))
		return null;
	return { source: meta.source as ErrorSource, code: meta.code };
}
