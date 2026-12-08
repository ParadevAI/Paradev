import { describe, expect, it } from "bun:test";
import { TRPCError } from "@trpc/server";
import { logTrpcError } from "./server-error-log";

const req = new Request("https://api.test/api/trpc/workspace.get", {
	headers: { "x-vercel-id": "iad1::abc123" },
});

function logged(error: TRPCError): string[] {
	const lines: string[] = [];
	logTrpcError({
		path: "workspace.get",
		error,
		req,
		log: (line) => lines.push(line),
	});
	return lines;
}

describe("logTrpcError", () => {
	it("writes one structured line for a thrown internal error", () => {
		const cause = new RangeError("pool exhausted");
		const lines = logged(
			new TRPCError({ code: "INTERNAL_SERVER_ERROR", cause }),
		);

		expect(lines).toHaveLength(1);
		expect(JSON.parse(lines[0] ?? "")).toEqual({
			event: "api.request_failed",
			route: "trpc:workspace.get",
			status: 500,
			code: "INTERNAL_SERVER_ERROR",
			errorName: "RangeError",
			errorMessage: "pool exhausted",
			requestId: "iad1::abc123",
		});
	});

	it("stays quiet for NOT_FOUND", () => {
		expect(logged(new TRPCError({ code: "NOT_FOUND" }))).toEqual([]);
	});
});
