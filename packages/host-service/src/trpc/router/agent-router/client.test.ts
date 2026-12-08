import { describe, expect, test } from "bun:test";
import { callRouter } from "./client";

const ORG = "11111111-2222-4333-8444-555555555555";

function auth(tokens: string[]) {
	let invalidated = 0;
	return {
		provider: {
			getHeaders: async () => ({
				Authorization: `Bearer ${tokens[Math.min(invalidated, tokens.length - 1)]}`,
			}),
			invalidateCache: () => {
				invalidated++;
			},
		},
		invalidations: () => invalidated,
	};
}

describe("callRouter", () => {
	test("sends the host's sign-in and organization, and retries once with a fresh token on 401", async () => {
		const seen: Headers[] = [];
		const signIn = auth(["stale", "fresh"]);
		const fetcher = (async (_url: string, init?: RequestInit) => {
			seen.push(new Headers(init?.headers));
			return seen.length === 1
				? new Response(null, { status: 401 })
				: Response.json({ accounts: [] });
		}) as unknown as typeof fetch;
		const result = await callRouter(
			{
				apiAuth: signIn.provider,
				organizationId: ORG,
				fetch: fetcher,
			},
			"/v1/accounts",
		);
		expect(result).toEqual({ accounts: [] });
		expect(seen.map((headers) => headers.get("authorization"))).toEqual([
			"Bearer stale",
			"Bearer fresh",
		]);
		expect(seen[1]?.get("x-superset-organization-id")).toBe(ORG);
		expect(signIn.invalidations()).toBe(1);
	});

	test("passes the router's message on with a matching error code", async () => {
		const fetcher = (async () =>
			Response.json(
				{
					error: {
						message: "Only an organization's owners and admins see its data.",
					},
				},
				{ status: 403 },
			)) as unknown as typeof fetch;
		const call = callRouter(
			{ organizationId: ORG, fetch: fetcher },
			"/v1/org/members",
		);
		await expect(call).rejects.toMatchObject({
			code: "FORBIDDEN",
			message: "Only an organization's owners and admins see its data.",
		});
	});

	test("an error page that is not JSON keeps its status", async () => {
		const fetcher = (async () =>
			new Response("<html>Bad gateway</html>", {
				status: 502,
			})) as unknown as typeof fetch;
		await expect(
			callRouter({ organizationId: ORG, fetch: fetcher }, "/v1/accounts"),
		).rejects.toMatchObject({
			code: "BAD_GATEWAY",
			message: "The router answered 502.",
		});
	});

	test("an unreachable router is SERVICE_UNAVAILABLE", async () => {
		const fetcher = (async () => {
			throw new TypeError("fetch failed");
		}) as unknown as typeof fetch;
		await expect(
			callRouter(
				{
					organizationId: ORG,
					fetch: fetcher,
				},
				"/v1/accounts",
			),
		).rejects.toMatchObject({
			code: "SERVICE_UNAVAILABLE",
		});
	});
});
