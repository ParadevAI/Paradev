import { expect, test } from "bun:test";
import { TRPCClientError } from "@trpc/client";
import { retryUnlessForbidden } from "./retryUnlessForbidden";

const answer = (code: string) =>
	TRPCClientError.from({
		error: { message: code, code: -32000, data: { code } },
	});

test("a refusal is final; another failure is tried twice more", () => {
	expect(retryUnlessForbidden(0, answer("FORBIDDEN"))).toBe(false);
	expect(retryUnlessForbidden(1, answer("INTERNAL_SERVER_ERROR"))).toBe(true);
	expect(retryUnlessForbidden(2, answer("INTERNAL_SERVER_ERROR"))).toBe(false);
	expect(retryUnlessForbidden(0, new Error("Network request failed"))).toBe(
		true,
	);
});
