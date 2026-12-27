import { expect, test } from "bun:test";
import { TRPCClientError } from "@trpc/client";
import { wakeRetry, wakeRetryDelayMs } from "./wakeRetry";

const refused = (code: string) =>
	new TRPCClientError("refused", {
		result: { error: { message: "refused", code: -32603, data: { code } } },
	});

test("a wake the server refused shows at once", () => {
	expect(wakeRetry(0, refused("INTERNAL_SERVER_ERROR"))).toBe(false);
});

test("a wake that could not reach the server tries again", () => {
	expect(wakeRetry(0, new TRPCClientError("Failed to fetch"))).toBe(true);
});

test("a wake the gateway could not pass on tries again", () => {
	expect(wakeRetry(0, refused("BAD_GATEWAY"))).toBe(true);
});

test("an unreachable wake stops after three tries", () => {
	expect(wakeRetry(3, new TRPCClientError("Failed to fetch"))).toBe(false);
});

test("each retry waits 700 ms longer", () => {
	expect([0, 1, 2].map(wakeRetryDelayMs)).toEqual([700, 1_400, 2_100]);
});
