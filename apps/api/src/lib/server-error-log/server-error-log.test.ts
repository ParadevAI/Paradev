import { describe, expect, it } from "bun:test";
import { TRPCError } from "@trpc/server";
import { DrizzleQueryError } from "drizzle-orm";
import { logTrpcError } from "./server-error-log";

const req = new Request("https://api.test/api/trpc/workspace.get", {
	headers: { "x-vercel-id": "iad1::abc123" },
});

function handled(error: TRPCError) {
	const lines: string[] = [];
	const reported: unknown[] = [];
	logTrpcError({
		path: "workspace.get",
		error,
		req,
		log: (line) => lines.push(line),
		report: (reportedError) => reported.push(reportedError),
	});
	return { lines, reported };
}

describe("logTrpcError", () => {
	it("writes one structured line for a thrown internal error", () => {
		const cause = new RangeError("pool exhausted");
		const { lines, reported } = handled(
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
		expect(reported).toEqual([cause]);
	});

	it("reports the driver error, not the query with its parameters", () => {
		const driverError = new Error("connection terminated");
		const { reported } = handled(
			new TRPCError({
				code: "INTERNAL_SERVER_ERROR",
				cause: new DrizzleQueryError(
					"insert into chat_events values ($1)",
					["private chat text"],
					driverError,
				),
			}),
		);

		expect(reported).toEqual([driverError]);
	});

	it("stays quiet for NOT_FOUND", () => {
		expect(handled(new TRPCError({ code: "NOT_FOUND" }))).toEqual({
			lines: [],
			reported: [],
		});
	});
});
