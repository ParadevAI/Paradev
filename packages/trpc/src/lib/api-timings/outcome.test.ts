import { describe, expect, test } from "bun:test";
import { TRPCError } from "@trpc/server";
import { outcomeOfError, outcomeOfToolError, timeCall } from "./outcome";
import type { ApiTiming } from "./recorder";

function clock(...readings: number[]) {
	return () => readings.shift() ?? 0;
}

describe("outcomeOfError", () => {
	test("NOT_FOUND and UNAUTHORIZED are normal traffic", () => {
		expect(outcomeOfError(new TRPCError({ code: "NOT_FOUND" }))).toBe("ok");
		expect(outcomeOfError(new TRPCError({ code: "UNAUTHORIZED" }))).toBe("ok");
	});

	test("other 4xx codes are client errors", () => {
		for (const code of [
			"BAD_REQUEST",
			"FORBIDDEN",
			"CONFLICT",
			"TOO_MANY_REQUESTS",
			"PRECONDITION_FAILED",
			"TIMEOUT",
		] as const) {
			expect(outcomeOfError(new TRPCError({ code }))).toBe("client_error");
		}
	});

	test("5xx codes and unknown throws are server errors", () => {
		for (const code of [
			"INTERNAL_SERVER_ERROR",
			"BAD_GATEWAY",
			"SERVICE_UNAVAILABLE",
			"GATEWAY_TIMEOUT",
		] as const) {
			expect(outcomeOfError(new TRPCError({ code }))).toBe("server_error");
		}
		expect(outcomeOfError(new Error("boom"))).toBe("server_error");
	});

	test("a tool's own throw is a client error", () => {
		expect(outcomeOfToolError(new Error("Task not found"))).toBe(
			"client_error",
		);
		expect(
			outcomeOfToolError(new TRPCError({ code: "INTERNAL_SERVER_ERROR" })),
		).toBe("server_error");
	});
});

describe("timeCall", () => {
	test("records the duration and returns the result untouched", async () => {
		const recorded: ApiTiming[] = [];
		const result = { ok: true as const, data: "value" };
		const returned = await timeCall(
			{ kind: "query", path: "task.list", run: async () => result },
			(timing) => recorded.push(timing),
			clock(100, 142),
		);
		expect(returned).toBe(result);
		expect(recorded).toEqual([
			{ kind: "query", path: "task.list", outcome: "ok", durationMs: 42 },
		]);
	});

	test("classes a failed result by its error", async () => {
		const recorded: ApiTiming[] = [];
		await timeCall(
			{
				kind: "mutation",
				path: "task.create",
				run: async () => ({
					ok: false as const,
					error: new TRPCError({ code: "INTERNAL_SERVER_ERROR" }),
				}),
			},
			(timing) => recorded.push(timing),
			clock(0, 7),
		);
		expect(recorded[0]?.outcome).toBe("server_error");
	});

	test("records and rethrows when the call throws", async () => {
		const recorded: ApiTiming[] = [];
		const failure = new Error("boom");
		const run = timeCall(
			{
				kind: "query",
				path: "task.list",
				run: async (): Promise<{ ok: true }> => {
					throw failure;
				},
			},
			(timing) => recorded.push(timing),
			clock(0, 5),
		);
		await expect(run).rejects.toBe(failure);
		expect(recorded[0]?.outcome).toBe("server_error");
	});
});
