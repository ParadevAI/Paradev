import { describe, expect, test } from "bun:test";
import type { TRPCError } from "@trpc/server";
import type { TrpcContext } from "./context";
import { publicProcedure, router } from "./index";

const caller = router({
	write: publicProcedure.mutation(() => {
		throw Object.assign(new Error("ENOSPC: no space left on device, mkdir"), {
			code: "ENOSPC",
			syscall: "mkdir",
		});
	}),
	crash: publicProcedure.mutation(() => {
		throw new Error("boom");
	}),
}).createCaller({} as TrpcContext);

async function errorOf(call: () => Promise<unknown>): Promise<TRPCError> {
	try {
		await call();
	} catch (err) {
		return err as TRPCError;
	}
	throw new Error("expected the call to fail");
}

describe("a full disk at the tRPC boundary", () => {
	test("an ENOSPC error becomes PRECONDITION_FAILED", async () => {
		const err = await errorOf(() => caller.write());
		expect(err.code).toBe("PRECONDITION_FAILED");
	});

	test("other errors stay internal", async () => {
		const err = await errorOf(() => caller.crash());
		expect(err.code).toBe("INTERNAL_SERVER_ERROR");
	});
});
