import { expect, test } from "bun:test";
import { TRPCError } from "@trpc/server";
import { createApiClient } from "./links";

test("a server error keeps its tRPC code on the client", async () => {
	const api = createApiClient(async () => {
		throw new TRPCError({ code: "NOT_FOUND", message: "Workspace not found" });
	});
	const error = await api.cloudWorkspace.get
		.query({ id: "00000000-0000-4000-8000-000000000001" })
		.catch((caught: unknown) => caught);
	expect(error).toMatchObject({
		message: "Workspace not found",
		data: { code: "NOT_FOUND" },
	});
});
