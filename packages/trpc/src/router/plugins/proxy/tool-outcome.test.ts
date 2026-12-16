import { describe, expect, test } from "bun:test";
import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import {
	resultErrorCode,
	resultOutcome,
	taggedErrorResult,
	thrownOutcome,
} from "./tool-outcome";

describe("thrownOutcome", () => {
	test.each([
		[
			"a vendor 5xx",
			new StreamableHTTPError(502, "Bad Gateway"),
			"vendor_error",
		],
		[
			"a vendor 4xx with a JSON-RPC error",
			new StreamableHTTPError(
				400,
				'Error POSTing to endpoint: {"jsonrpc":"2.0","error":{"code":-32602,"message":"Invalid params"},"id":1}',
			),
			"vendor_error",
		],
		[
			"a JSON-RPC error from the vendor",
			new McpError(ErrorCode.InvalidParams, "bad"),
			"vendor_error",
		],
		[
			"a timeout",
			new McpError(ErrorCode.RequestTimeout, "timed out"),
			"proxy_error",
		],
		[
			"a closed connection",
			new McpError(ErrorCode.ConnectionClosed, "closed"),
			"proxy_error",
		],
		[
			"a 4xx with no JSON-RPC body",
			new StreamableHTTPError(403, "Forbidden"),
			"proxy_error",
		],
		["a network failure", new TypeError("fetch failed"), "proxy_error"],
	] as const)("%s is %s", (_, error, outcome) => {
		expect(thrownOutcome(error)).toBe(outcome);
	});
});

describe("resultOutcome", () => {
	test("a result is ok, and a vendor result with isError is the tool's own", () => {
		expect(resultOutcome({ content: [] })).toBe("ok");
		expect(resultOutcome({ isError: true, content: [] })).toBe("tool_error");
	});

	test("a result the proxy wrote follows its source", () => {
		expect(
			resultOutcome(taggedErrorResult("x", "proxy", "target_unresolved")),
		).toBe("proxy_error");
		expect(resultOutcome(taggedErrorResult("x", "auth", "needs_auth"))).toBe(
			"needs_auth",
		);
		expect(
			resultOutcome(taggedErrorResult("x", "auth", "credential_rejected")),
		).toBe("credential_rejected");
	});

	test("the error code comes from the proxy's tag, else the vendor's structured content", () => {
		expect(
			resultErrorCode(taggedErrorResult("x", "tool", "tool_not_offered")),
		).toBe("tool_not_offered");
		expect(
			resultErrorCode({
				isError: true,
				content: [],
				structuredContent: { error_code: "rate_limited" },
			}),
		).toBe("rate_limited");
		expect(
			resultErrorCode({ content: [], structuredContent: { error_code: "x" } }),
		).toBeUndefined();
	});
});
