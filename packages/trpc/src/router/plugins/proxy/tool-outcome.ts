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

/** A vendor's code goes to analytics, so only a short identifier, never free text. */
const VENDOR_CODE = /^[A-Za-z0-9_.:-]{1,64}$/;

// Only results we wrote are trusted: a vendor can put any key in its own _meta.
const tags = new WeakMap<object, ErrorTag>();

const NO_ANSWER_CODES: Record<number, string> = {
	[ErrorCode.RequestTimeout]: "upstream_timeout",
	[ErrorCode.ConnectionClosed]: "connection_closed",
};

type ThrownTag = { source: "proxy" | "vendor"; code: string };

const REASON_LIMIT = 500;

/** The SDK puts the vendor's response body in the message, after a prefix. */
function jsonRpcErrorCode(message: string): number | undefined {
	const start = message.indexOf("{");
	if (start === -1) return undefined;
	try {
		const body = JSON.parse(message.slice(start)) as {
			error?: { code?: unknown };
		};
		return typeof body.error?.code === "number" ? body.error.code : undefined;
	} catch {
		return undefined;
	}
}

function httpFailure(error: StreamableHTTPError): ThrownTag {
	const rpc = jsonRpcErrorCode(error.message);
	if (rpc !== undefined) return { source: "vendor", code: `jsonrpc_${rpc}` };
	const status = error.code;
	return {
		source: "vendor",
		code:
			status === undefined || status < 100
				? "unexpected_response"
				: `http_${status}`,
	};
}

/** Whose failure an error thrown by a vendor call is; null for an error that is not the vendor's answer, or its absence. */
export function thrownTag(error: unknown): ThrownTag | null {
	if (error instanceof StreamableHTTPError) return httpFailure(error);
	if (error instanceof McpError) {
		const code = NO_ANSWER_CODES[error.code];
		return code
			? { source: "proxy", code }
			: { source: "vendor", code: `jsonrpc_${error.code}` };
	}
	if (noAnswer(error)) return { source: "proxy", code: "no_answer" };
	return null;
}

export function thrownOutcome(error: unknown): PluginToolOutcome {
	const tag = thrownTag(error);
	return tag ? SOURCE_OUTCOMES[tag.source] : "proxy_error";
}

export function upstreamFailure(
	plugin: string,
	error: unknown,
): CallToolResult {
	const tag = thrownTag(error);
	if (!tag) throw error;
	const message = error instanceof Error ? error.message : String(error);
	const reason =
		message.length > REASON_LIMIT
			? `${message.slice(0, REASON_LIMIT)}…`
			: message;
	return taggedErrorResult(
		tag.source === "vendor"
			? `${plugin} failed to run the tool: ${reason}`
			: `Could not reach ${plugin}: ${reason}`,
		tag.source,
		tag.code,
	);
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

export function withoutUntrustedErrorTag(
	result: CallToolResult,
): CallToolResult {
	if (
		tags.has(result) ||
		!result._meta ||
		!Object.hasOwn(result._meta, ERROR_META_KEY)
	)
		return result;
	const { [ERROR_META_KEY]: _untrusted, ...metadata } = result._meta;
	return { ...result, _meta: metadata };
}

export function keepTag<T extends CallToolResult>(
	from: CallToolResult,
	to: T,
): T {
	const tag = tags.get(from);
	if (tag) tags.set(to, tag);
	return to;
}

/** fetch rejects with a TypeError whose cause is the network error when no response arrives, and with these names on abort or timeout. A TypeError with no cause is a bug of ours. */
const noAnswer = (error: unknown) =>
	(error instanceof TypeError && error.cause !== undefined) ||
	(error instanceof Error &&
		(error.name === "AbortError" || error.name === "TimeoutError"));

const ourBug = (error: unknown) =>
	(error instanceof TypeError || error instanceof ReferenceError) &&
	error.cause === undefined;

export function caughtToolFailure(error: unknown): CallToolResult {
	if (ourBug(error)) throw error;
	const text = `Error: ${error instanceof Error ? error.message : String(error)}`;
	const status = (error as { code?: unknown } | null)?.code;
	if (typeof status === "number" && status >= 500)
		return taggedErrorResult(text, "vendor", `http_${status}`);
	if (noAnswer(error)) return taggedErrorResult(text, "proxy", "no_answer");
	return { isError: true, content: [{ type: "text" as const, text }] };
}
