import { expect, test } from "bun:test";
import { getHostId } from "@superset/shared/host-info";
import type { HostServiceContext } from "../../../types";
import { systemRouter } from "./system";

function fixture(allowed: boolean | Error) {
	const checks: unknown[] = [];
	const context = {
		isAuthenticated: true,
		organizationId: "org",
		userId: "requester",
		api: {
			host: {
				authorizeUpdate: {
					query: async (input: unknown) => {
						checks.push(input);
						if (allowed instanceof Error) throw allowed;
						return { allowed };
					},
				},
			},
		},
	} as unknown as HostServiceContext;
	return { context, checks };
}
test("reports self-update as unavailable to released clients", async () => {
	const f = fixture(true);
	expect(
		await systemRouter.createCaller(f.context).updateStatus(),
	).toMatchObject({
		phase: "idle",
		target: null,
		startedAt: null,
		error: null,
		updatable: false,
	});
});
test("direct API calls by non-owners cannot start the updater", async () => {
	const f = fixture(false);
	await expect(
		systemRouter.createCaller(f.context).update({ version: "1.27.0" }),
	).rejects.toMatchObject({ code: "FORBIDDEN" });
});
test("a PSK without caller identity cannot fall back to the host's owner credentials", async () => {
	const f = fixture(true);
	f.context.userId = undefined;
	await expect(
		systemRouter.createCaller(f.context).update({ version: "1.27.0" }),
	).rejects.toMatchObject({ code: "FORBIDDEN" });
	expect(f.checks).toEqual([]);
});
test("ownership lookup failure denies the update before download", async () => {
	const f = fixture(new Error("cloud unavailable"));
	await expect(
		systemRouter.createCaller(f.context).update({ version: "1.27.0" }),
	).rejects.toThrow("cloud unavailable");
});
test("even an authenticated owner cannot replace the installation", async () => {
	const f = fixture(true);
	await expect(
		systemRouter.createCaller(f.context).update({
			version: "1.27.0",
			userId: "forged-owner",
			machineId: "other-machine",
		} as { version: string }),
	).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
	expect(f.checks).toEqual([
		{ organizationId: "org", machineId: getHostId(), userId: "requester" },
	]);
});
test("missing PSK authentication is rejected before cloud authorization", async () => {
	const f = fixture(true);
	f.context.isAuthenticated = false;
	await expect(
		systemRouter.createCaller(f.context).update({ version: "1.27.0" }),
	).rejects.toMatchObject({ code: "UNAUTHORIZED" });
	expect(f.checks).toEqual([]);
});
