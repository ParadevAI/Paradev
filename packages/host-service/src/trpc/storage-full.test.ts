import { afterEach, describe, expect, test } from "bun:test";
import type { TRPCError } from "@trpc/server";
import type { HostServiceContext } from "../types";
import { createCallerFactory, publicProcedure, router } from "./index";

function failWith(message: string, fields: Record<string, unknown>) {
	return publicProcedure.mutation(() => {
		throw Object.assign(new Error(message), fields);
	});
}

const caller = createCallerFactory(
	router({
		mkdir: failWith("ENOSPC: no space left on device, mkdir", {
			code: "ENOSPC",
			syscall: "mkdir",
		}),
		insert: failWith("database or disk is full", { code: "SQLITE_FULL" }),
		watch: failWith("ENOSPC: System limit reached, watch", {
			code: "ENOSPC",
			syscall: "watch",
		}),
		busy: failWith("database is locked", { code: "SQLITE_BUSY" }),
		ioerr: failWith("disk I/O error", { code: "SQLITE_IOERR_WRITE" }),
		eio: failWith("EIO: i/o error, write", { code: "EIO" }),
		mentionsDiskFull: failWith("snapshot write failed: ENOSPC", {}),
	}),
)({} as unknown as HostServiceContext);

async function codeOf(call: () => Promise<unknown>): Promise<string> {
	try {
		await call();
	} catch (err) {
		return (err as TRPCError).code;
	}
	throw new Error("expected the call to fail");
}

const originalRunMode = process.env.SUPERSET_HOST_RUN_MODE;
afterEach(() => {
	if (originalRunMode === undefined) delete process.env.SUPERSET_HOST_RUN_MODE;
	else process.env.SUPERSET_HOST_RUN_MODE = originalRunMode;
});

describe("a full disk at the tRPC boundary", () => {
	test("ENOSPC and SQLITE_FULL become PRECONDITION_FAILED", async () => {
		delete process.env.SUPERSET_HOST_RUN_MODE;
		expect(await codeOf(() => caller.mkdir())).toBe("PRECONDITION_FAILED");
		expect(await codeOf(() => caller.insert())).toBe("PRECONDITION_FAILED");
	});

	test("other failures stay internal", async () => {
		delete process.env.SUPERSET_HOST_RUN_MODE;
		for (const call of [
			caller.watch,
			caller.busy,
			caller.ioerr,
			caller.eio,
			caller.mentionsDiskFull,
		]) {
			expect(await codeOf(() => call())).toBe("INTERNAL_SERVER_ERROR");
		}
	});

	test("a full disk in a cloud sandbox stays internal", async () => {
		process.env.SUPERSET_HOST_RUN_MODE = "sandbox";
		expect(await codeOf(() => caller.mkdir())).toBe("INTERNAL_SERVER_ERROR");
		expect(await codeOf(() => caller.insert())).toBe("INTERNAL_SERVER_ERROR");
	});
});
