import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getHostId } from "@superset/shared/host-info";
import type { ApiClient } from "../api-client";
import { writeManifest } from "../host/manifest";
import { resolveHostTarget } from "./resolveHostTarget";

const seen: Headers[] = [];
const relay = Bun.serve({
	port: 0,
	fetch: (request) => {
		seen.push(request.headers);
		return Response.json([{ result: { data: { json: [] } } }]);
	},
});
afterAll(() => relay.stop(true));

const api = {
	host: {
		relayEndpoint: { query: async () => ({ url: relay.url.origin }) },
	},
} as unknown as ApiClient;

describe("resolveHostTarget", () => {
	test("a batch of one query per workspace stays under the host's 16 KiB header limit", async () => {
		const workspaceIds = Array.from({ length: 407 }, () => crypto.randomUUID());
		const host = Bun.serve({
			hostname: "127.0.0.1",
			port: 0,
			fetch: (request) => {
				const inputs = JSON.parse(
					new URL(request.url).searchParams.get("input") ?? "{}",
				) as Record<string, { json: { workspaceId: string } }>;
				return Response.json(
					Object.values(inputs).map((input) => ({
						result: {
							data: {
								json: {
									paneId: null,
									tabId: null,
									layout: { activeTabId: input.json.workspaceId, tabs: [] },
								},
							},
						},
					})),
				);
			},
		});
		try {
			const target = await resolveHostTarget({
				requestedHostId: "snapshot-host",
				organizationId: "1c0587c9-a74c-423c-ae40-b97296ad9b27",
				userJwt: "",
				api: {
					host: {
						relayEndpoint: { query: async () => ({ url: host.url.origin }) },
					},
				} as unknown as ApiClient,
			});
			const layouts = await Promise.all(
				workspaceIds.map((workspaceId) =>
					target.client.panes.list.query({ workspaceId }),
				),
			);
			expect(layouts.map((result) => result.layout.activeTabId)).toEqual(
				workspaceIds,
			);
		} finally {
			host.stop(true);
		}
	});

	test("a cloud workspace calls the relay with no bearer, so its firewall-added credential is what counts", async () => {
		const target = await resolveHostTarget({
			requestedHostId: "some-other-host",
			organizationId: "1c0587c9-a74c-423c-ae40-b97296ad9b27",
			userJwt: "",
			api,
		});

		await target.client.workspace.list.query();

		expect(target.kind).toBe("remote");
		expect(seen.at(-1)?.get("authorization")).toBeNull();
	});

	test("a signed-in caller still sends its bearer to the relay", async () => {
		const target = await resolveHostTarget({
			requestedHostId: "some-other-host",
			organizationId: "1c0587c9-a74c-423c-ae40-b97296ad9b27",
			userJwt: "user-jwt",
			api,
		});

		await target.client.workspace.list.query();

		expect(seen.at(-1)?.get("authorization")).toBe("Bearer user-jwt");
	});

	async function withLocalHost(run: (organizationId: string) => Promise<void>) {
		const organizationId = crypto.randomUUID();
		const previousHome = process.env.SUPERSET_HOME_DIR;
		const home = mkdtempSync(join(tmpdir(), "cli-local-owner-"));
		process.env.SUPERSET_HOME_DIR = home;
		try {
			writeManifest({
				organizationId,
				endpoint: relay.url.origin,
				authToken: "test-host",
				pid: process.pid,
				startedAt: Date.now(),
			});
			await run(organizationId);
		} finally {
			if (previousHome === undefined) delete process.env.SUPERSET_HOME_DIR;
			else process.env.SUPERSET_HOME_DIR = previousHome;
			rmSync(home, { recursive: true, force: true });
		}
	}

	test("a local API key stamps the same owner as a signed-in desktop", () =>
		withLocalHost(async (organizationId) => {
			const payload = Buffer.from(
				JSON.stringify({ sub: "local-owner" }),
			).toString("base64url");
			const target = await resolveHostTarget({
				organizationId,
				requestedHostId: getHostId(),
				userJwt: "sk_live_local_fixture",
				api,
				fetchImpl: (async () =>
					Response.json({
						token: `header.${payload}.signature`,
					})) as unknown as typeof fetch,
			});
			await target.client.workspace.list.query();
			expect(seen.at(-1)?.get("x-superset-user-id")).toBe("local-owner");
			expect(seen.at(-1)?.get("authorization")).toBe("Bearer test-host");
		}));
	test("a token outage preserves local reads but refuses unowned writes", () =>
		withLocalHost(async (organizationId) => {
			const target = await resolveHostTarget({
				organizationId,
				requestedHostId: getHostId(),
				userJwt: "sk_live_local_offline",
				api,
				fetchImpl: (async () =>
					new Response(null, { status: 503 })) as unknown as typeof fetch,
			});
			await target.client.workspace.list.query();
			expect(seen.at(-1)?.get("x-superset-user-id")).toBeNull();
			const before = seen.length;
			await expect(
				target.client.workspace.delete.mutate({ id: crypto.randomUUID() }),
			).rejects.toThrow("503");
			expect(seen).toHaveLength(before);
		}));
	test("an API key is traded for a JWT before it reaches the relay", async () => {
		const target = await resolveHostTarget({
			requestedHostId: "some-other-host",
			organizationId: "1c0587c9-a74c-423c-ae40-b97296ad9b27",
			userJwt: "sk_live_remote",
			api,
			fetchImpl: (async () =>
				Response.json({
					token: "minted.jwt.token",
				})) as unknown as typeof fetch,
		});

		await target.client.workspace.list.query();

		expect(seen.at(-1)?.get("authorization")).toBe("Bearer minted.jwt.token");
		expect(target.ws.token).toBe("minted.jwt.token");
	});

	test("explains that the cloud is not one host", async () => {
		await expect(
			resolveHostTarget({
				requestedHostId: "cloud",
				organizationId: "1c0587c9-a74c-423c-ae40-b97296ad9b27",
				userJwt: "a.b.c",
				api,
			}),
		).rejects.toThrow("`--host cloud` is not one host");
	});
});
