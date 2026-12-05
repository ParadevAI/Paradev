import { describe, expect, test } from "bun:test";
import type { TRPCError } from "@trpc/server";
import type { HostServiceContext } from "../types";
import { createCallerFactory, publicProcedure, router } from "./index";

const testRouter = router({
	mkdir: publicProcedure.mutation(() => {
		throw Object.assign(new Error("ENOSPC: no space left on device, mkdir"), {
			code: "ENOSPC",
			syscall: "mkdir",
		});
	}),
	insert: publicProcedure.mutation(() => {
		throw Object.assign(new Error("database or disk is full"), {
			code: "SQLITE_FULL",
		});
	}),
	watch: publicProcedure.mutation(() => {
		throw Object.assign(new Error("ENOSPC: System limit reached, watch"), {
			code: "ENOSPC",
			syscall: "watch",
		});
	}),
});

const caller = createCallerFactory(testRouter)(
	{} as unknown as HostServiceContext,
);

async function errorOf(call: () => Promise<unknown>): Promise<TRPCError> {
	try {
		await call();
	} catch (err) {
		return err as TRPCError;
	}
	throw new Error("expected the call to fail");
}

describe("a full disk at the tRPC boundary", () => {
	test("an ENOSPC fs error becomes PRECONDITION_FAILED", async () => {
		const err = await errorOf(() => caller.mkdir());
		expect(err.code).toBe("PRECONDITION_FAILED");
		expect(err.message).toBe("ENOSPC: no space left on device, mkdir");
	});

	test("a full SQLite database becomes PRECONDITION_FAILED", async () => {
		const err = await errorOf(() => caller.insert());
		expect(err.code).toBe("PRECONDITION_FAILED");
	});

	test("the inotify watch limit stays internal", async () => {
		const err = await errorOf(() => caller.watch());
		expect(err.code).toBe("INTERNAL_SERVER_ERROR");
	});
});
