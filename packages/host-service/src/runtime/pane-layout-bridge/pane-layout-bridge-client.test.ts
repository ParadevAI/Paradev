import { describe, expect, test } from "bun:test";
import { TRPCError } from "@trpc/server";
import { PaneLayoutBridgeClient } from "./pane-layout-bridge-client";

async function codeForBodilessStatus(status: number): Promise<string> {
	using server = Bun.serve({
		port: 0,
		hostname: "127.0.0.1",
		fetch: () => new Response(null, { status }),
	});
	const client = new PaneLayoutBridgeClient({
		url: `http://127.0.0.1:${server.port}`,
		secret: "test",
	});
	const error = await client
		.apply({ workspaceId: "ws", op: { type: "list" } })
		.catch((err: unknown) => err);
	if (!(error instanceof TRPCError)) throw new Error("expected a TRPCError");
	return error.code;
}

describe("PaneLayoutBridgeClient", () => {
	test("a 408 means the desktop never took the op", async () => {
		expect(await codeForBodilessStatus(408)).toBe("SERVICE_UNAVAILABLE");
	});

	test("a 504 still means the desktop may apply the op later", async () => {
		expect(await codeForBodilessStatus(504)).toBe("TIMEOUT");
	});
});
