import { expect, test } from "bun:test";
import { buildHostRoutingKey } from "@superset/shared/host-routing";
import type { ApiClient } from "../api-client";
import { readRelayPresence } from "./presence";

const org = "11111111-1111-4111-8111-111111111111";
const api = {
	host: {
		relayEndpoint: { query: async () => ({ url: "https://relay.test" }) },
	},
} as unknown as ApiClient;

function relay(online: Set<string>, status = 200) {
	const requests: { url: string; auth: string | null }[] = [];
	const fetchImpl = (async (url: string, init?: RequestInit) => {
		requests.push({
			url,
			auth: new Headers(init?.headers).get("authorization"),
		});
		const keys = decodeURIComponent(
			new URL(url).searchParams.get("hostIds") ?? "",
		).split(",");
		const hosts = Object.fromEntries(
			keys
				.filter((key) => online.has(key))
				.map((key) => [key, { online: true }]),
		);
		return new Response(JSON.stringify({ hosts }), { status });
	}) as unknown as typeof fetch;
	return { fetchImpl, requests };
}

test("reads presence from the relay with the user's token, 50 hosts per request", async () => {
	const hostIds = Array.from({ length: 51 }, (_, i) => `host-${i}`);
	const { fetchImpl, requests } = relay(
		new Set([buildHostRoutingKey(org, "host-50")]),
	);
	const presence = await readRelayPresence({
		api,
		bearer: "user-jwt",
		organizationId: org,
		hostIds,
		fetchImpl,
	});
	expect(requests).toHaveLength(2);
	expect(requests.every((request) => request.auth === "Bearer user-jwt")).toBe(
		true,
	);
	expect(requests[0]?.url.startsWith("https://relay.test/presence?")).toBe(
		true,
	);
	expect(presence?.["host-50"]).toBe(true);
	expect(presence?.["host-0"]).toBe(false);
});

test("is null when the relay cannot be asked, so the caller falls back to the API", async () => {
	const { fetchImpl, requests } = relay(new Set(), 500);
	expect(
		await readRelayPresence({
			api,
			bearer: "user-jwt",
			organizationId: org,
			hostIds: ["a"],
			fetchImpl,
		}),
	).toBeNull();
	expect(
		await readRelayPresence({
			api,
			bearer: "",
			organizationId: org,
			hostIds: ["a"],
			fetchImpl,
		}),
	).toBeNull();
	expect(requests).toHaveLength(1);
});
