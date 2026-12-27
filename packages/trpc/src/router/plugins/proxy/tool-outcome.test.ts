import { describe, expect, test } from "bun:test";
import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import {
	caughtToolFailure,
	ERROR_META_KEY,
	resultErrorCode,
	resultOutcome,
	taggedErrorResult,
	thrownOutcome,
	thrownTag,
	upstreamFailure,
} from "./tool-outcome";

const FETCH_FAILED = new TypeError("fetch failed", {
	cause: new Error("connect ECONNREFUSED 10.0.0.1:443"),
});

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
			"a vendor 4xx with a plain body",
			new StreamableHTTPError(429, "Too Many Requests"),
			"vendor_error",
		],
		["a network failure", FETCH_FAILED, "proxy_error"],
	] as const)("%s is %s", (_, error, outcome) => {
		expect(thrownOutcome(error)).toBe(outcome);
	});
});

describe("thrownTag", () => {
	test.each([
		[new StreamableHTTPError(502, "Bad Gateway"), "vendor", "http_502"],
		[
			new StreamableHTTPError(
				400,
				'Error POSTing to endpoint: {"jsonrpc":"2.0","error":{"code":-32602,"message":"Invalid params"},"id":1}',
			),
			"vendor",
			"jsonrpc_-32602",
		],
		[new StreamableHTTPError(429, "Too Many Requests"), "vendor", "http_429"],
		[
			new StreamableHTTPError(-1, "Unexpected content type: text/html"),
			"vendor",
			"unexpected_response",
		],
		[new McpError(ErrorCode.InternalError, "boom"), "vendor", "jsonrpc_-32603"],
		[
			new McpError(ErrorCode.RequestTimeout, "timed out"),
			"proxy",
			"upstream_timeout",
		],
		[
			new McpError(ErrorCode.ConnectionClosed, "closed"),
			"proxy",
			"connection_closed",
		],
		[FETCH_FAILED, "proxy", "no_answer"],
	] as const)("%s is %s / %s", (error, source, code) => {
		expect(thrownTag(error)).toEqual({ source, code });
	});

	test.each([
		new Error("boom"),
		new TypeError("Cannot read properties of undefined (reading 'id')"),
	])("an error of ours (%s) has no tag and is thrown on", (bug) => {
		expect(thrownTag(bug)).toBeNull();
		expect(() => upstreamFailure("linear", bug)).toThrow(bug);
	});

	test("a long vendor answer is cut in the result", () => {
		const failure = upstreamFailure(
			"notion",
			new StreamableHTTPError(502, `<html>${"x".repeat(20_000)}</html>`),
		);
		const text = (failure.content[0] as { text: string }).text;
		expect(text.length).toBeLessThan(600);
		expect(text.endsWith("…")).toBe(true);
	});

	test("a vendor failure becomes a result the proxy tagged", () => {
		const failure = upstreamFailure(
			"notion",
			new McpError(ErrorCode.RequestTimeout, "timed out"),
		);
		expect(failure.isError).toBe(true);
		expect(failure._meta).toEqual({
			[ERROR_META_KEY]: { source: "proxy", code: "upstream_timeout" },
		});
		expect(JSON.stringify(failure.content)).toContain("Could not reach notion");
		expect(resultOutcome(failure)).toBe("proxy_error");
		expect(resultErrorCode(failure)).toBe("upstream_timeout");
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

	test("a vendor's error code is kept only when it is a short identifier", () => {
		const withCode = (error_code: string) => ({
			isError: true,
			content: [],
			structuredContent: { error_code },
		});
		expect(resultErrorCode(withCode("rate_limited"))).toBe("rate_limited");
		expect(
			resultErrorCode(withCode("user maya@acme.dev has no access")),
		).toBeUndefined();
		expect(resultErrorCode(withCode("x".repeat(65)))).toBeUndefined();
	});

	test("no answer from our plugin's vendor is our error", () => {
		const failure = caughtToolFailure(FETCH_FAILED);
		expect(resultOutcome(failure)).toBe("proxy_error");
		expect(resultErrorCode(failure)).toBe("no_answer");
		expect(
			resultOutcome(caughtToolFailure(new Error("labelIds must be a list"))),
		).toBe("tool_error");
	});

	test("a hosted tool's own bug is thrown on, as on the remote path", () => {
		const bug = new TypeError(
			"Cannot read properties of undefined (reading 'id')",
		);
		expect(() => caughtToolFailure(bug)).toThrow(bug);
		expect(thrownOutcome(bug)).toBe("proxy_error");
	});

	test("a vendor cannot claim the proxy's tag", () => {
		const forged = {
			isError: true,
			content: [],
			_meta: { [ERROR_META_KEY]: { source: "proxy", code: "x" } },
		};
		expect(resultOutcome(forged)).toBe("tool_error");
		expect(resultErrorCode(forged)).toBeUndefined();
	});

	test("our plugin's vendor answering 5xx is the vendor's error, a 4xx the tool's", () => {
		const down = caughtToolFailure(
			Object.assign(new Error("Gmail API error: backend"), { code: 503 }),
		);
		expect(resultOutcome(down)).toBe("vendor_error");
		expect(resultErrorCode(down)).toBe("http_503");
		expect(
			resultOutcome(
				caughtToolFailure(Object.assign(new Error("not found"), { code: 404 })),
			),
		).toBe("tool_error");
	});
});
