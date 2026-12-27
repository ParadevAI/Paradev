import { describe, expect, test } from "bun:test";
import { TRPCClientError } from "@trpc/client";
import { loadLinearConnection } from "./loadLinearConnection";

function trpcError(code: string) {
	return TRPCClientError.from({
		error: { message: code, code: -32000, data: { code } },
	});
}

describe("loadLinearConnection", () => {
	test("returns the connection", async () => {
		expect(await loadLinearConnection(async () => ({ id: "a" }))).toEqual({
			connection: { id: "a" },
			hasConflict: false,
		});
	});

	test("turns CONFLICT into hasConflict", async () => {
		expect(
			await loadLinearConnection(async () => {
				throw trpcError("CONFLICT");
			}),
		).toEqual({ connection: null, hasConflict: true });
	});

	test("rethrows other errors", async () => {
		await expect(
			loadLinearConnection(async () => {
				throw trpcError("INTERNAL_SERVER_ERROR");
			}),
		).rejects.toBeInstanceOf(TRPCClientError);
	});
});
