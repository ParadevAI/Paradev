import { afterAll, describe, expect, test } from "bun:test";
import type { ApiClient } from "../api-client";
import { resolveCloudWorkspaceTarget } from "./resolveCloudWorkspaceTarget";

let gateStatus = 410;
const server = Bun.serve({
	port: 0,
	fetch: (request) =>
		request.headers.get("authorization") === "Bearer woken"
			? Response.json([{ result: { data: { json: [] } } }])
			: new Response(null, { status: gateStatus }),
});
afterAll(() => server.stop(true));

const url = server.url.origin;
const unaddressed = `x.${btoa(JSON.stringify({ sub: "ws" }))}.y`;

function api(calls: string[]): ApiClient {
	const expiresAt = new Date(Date.now() + 3_600_000);
	return {
		cloudWorkspace: {
			tickets: {
				mutate: async ({ ids }: { ids: string[] }) => {
					calls.push("tickets");
					return {
						tickets: [{ id: ids[0], url, token: unaddressed, expiresAt }],
					};
				},
			},
			access: {
				mutate: async () => {
					calls.push("wake");
					return { url, token: "woken", expiresAt };
				},
			},
		},
	} as unknown as ApiClient;
}

describe("resolveCloudWorkspaceTarget", () => {
	test("wakes once when the gate answers 410", async () => {
		gateStatus = 410;
		const calls: string[] = [];
		await resolveCloudWorkspaceTarget({
			api: api(calls),
			organizationId: "org",
			workspaceId: "ws-asleep",
		});
		expect(calls).toEqual(["tickets", "wake"]);
	});

	test.each([
		[425, "still being set up"],
		[401, ""],
		[502, ""],
	])("never wakes on %i", async (status, message) => {
		gateStatus = status;
		const calls: string[] = [];
		await expect(
			resolveCloudWorkspaceTarget({
				api: api(calls),
				organizationId: "org",
				workspaceId: `ws-${status}`,
			}),
		).rejects.toThrow(message);
		expect(calls).toEqual(["tickets"]);
	});
});
