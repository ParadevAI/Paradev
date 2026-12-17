import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
	type CallToolResult,
	ErrorCode,
	McpError,
} from "@modelcontextprotocol/sdk/types.js";
import type { PluginToolOutcome } from "../../../lib/plugin-activation";

export const ERROR_META_KEY = "sh.superset/error";

export type ErrorSource = "proxy" | "vendor" | "tool" | "auth";

export type AuthErrorCode = "needs_auth" | "credential_rejected";

interface ErrorTag {
	source: ErrorSource;
	code: string;
}

const SOURCE_OUTCOMES: Record<
	Exclude<ErrorSource, "auth">,
	PluginToolOutcome
> = {
	proxy: "proxy_error",
	vendor: "vendor_error",
	tool: "tool_error",
};

const NO_ANSWER = new Set<number>([
	ErrorCode.RequestTimeout,
	ErrorCode.ConnectionClosed,
]);

/** A vendor's code goes to analytics, so only a short identifier, never free text. */
const VENDOR_CODE = /^[A-Za-z0-9_.:-]{1,64}$/;

// Only results we wrote are trusted: a vendor can put any key in its own _meta.
const tags = new WeakMap<object, ErrorTag>();

export function thrownOutcome(error: unknown): PluginToolOutcome {
	if (error instanceof StreamableHTTPError) return "vendor_error";
	if (error instanceof McpError)
		return NO_ANSWER.has(error.code) ? "proxy_error" : "vendor_error";
	return "proxy_error";
}

export function resultOutcome(result: CallToolResult): PluginToolOutcome {
	const tag = tags.get(result);
	if (tag?.source === "auth")
		return tag.code === "credential_rejected"
			? "credential_rejected"
			: "needs_auth";
	if (tag) return SOURCE_OUTCOMES[tag.source];
	return result.isError ? "tool_error" : "ok";
}

export function resultErrorCode(result: CallToolResult): string | undefined {
	const tag = tags.get(result);
	if (tag) return tag.code;
	if (!result.isError) return undefined;
	const code = (
		result.structuredContent as { error_code?: unknown } | undefined
	)?.error_code;
	return typeof code === "string" && VENDOR_CODE.test(code) ? code : undefined;
}

export function taggedErrorResult(
	text: string,
	source: ErrorSource,
	code: string,
): CallToolResult {
	const result: CallToolResult = {
		isError: true,
		content: [{ type: "text" as const, text }],
		_meta: { [ERROR_META_KEY]: { source, code } },
	};
	tags.set(result, { source, code });
	return result;
}

export function keepTag<T extends CallToolResult>(
	from: CallToolResult,
	to: T,
): T {
	const tag = tags.get(from);
	if (tag) tags.set(to, tag);
	return to;
}

/** fetch rejects with a TypeError when no response arrives, and with these names on abort or timeout. */
const noAnswer = (error: unknown) =>
	error instanceof TypeError ||
	(error instanceof Error &&
		(error.name === "AbortError" || error.name === "TimeoutError"));

export function caughtToolFailure(error: unknown): CallToolResult {
	const text = `Error: ${error instanceof Error ? error.message : String(error)}`;
	const status = (error as { code?: unknown } | null)?.code;
	if (typeof status === "number" && status >= 500)
		return taggedErrorResult(text, "vendor", `http_${status}`);
	if (noAnswer(error)) return taggedErrorResult(text, "proxy", "no_answer");
	return { isError: true, content: [{ type: "text" as const, text }] };
}
