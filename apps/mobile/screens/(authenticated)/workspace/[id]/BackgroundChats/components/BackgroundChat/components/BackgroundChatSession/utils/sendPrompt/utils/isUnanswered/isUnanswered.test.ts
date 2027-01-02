import { expect, test } from "bun:test";
import { TRPCClientError } from "@trpc/client";
import { isUnanswered } from "./isUnanswered";

function answered(code: string) {
	return new TRPCClientError("refused", {
		result: { error: { message: "refused", code: -32603, data: { code } } },
	});
}

test("the relay's own answer for an offline or slow host is not a refusal by the host", () => {
	expect(isUnanswered(answered("SERVICE_UNAVAILABLE"))).toBe(true);
	expect(isUnanswered(answered("BAD_GATEWAY"))).toBe(true);
});

test("an answer from the host is a refusal", () => {
	expect(isUnanswered(answered("BAD_REQUEST"))).toBe(false);
	expect(isUnanswered(answered("INTERNAL_SERVER_ERROR"))).toBe(false);
});

test("a request with no answer at all is unanswered", () => {
	expect(isUnanswered(new TRPCClientError("Network request failed"))).toBe(
		true,
	);
});
