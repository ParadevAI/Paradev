import { describe, expect, test } from "bun:test";
import { firstRouterAccountAt } from "./router-accounts";

const SIGNED_IN = new Headers({ authorization: "Bearer token" });

function answering(status: number, body: unknown) {
	const calls: { url: string; headers: Record<string, string> }[] = [];
	const fetchImpl = (async (url: string, init: RequestInit) => {
		calls.push({ url, headers: init.headers as Record<string, string> });
		return new Response(JSON.stringify(body), { status });
	}) as unknown as typeof fetch;
	return { calls, fetchImpl };
}

describe("firstRouterAccountAt", () => {
	test("is the earliest account that is not revoked", async () => {
		const { calls, fetchImpl } = answering(200, {
			accounts: [
				{ status: "revoked", createdAt: "2026-11-01T00:00:00Z" },
				{ status: "expired", createdAt: "2026-11-20T00:00:00Z" },
				{ status: "ok", createdAt: "2026-11-10T00:00:00Z" },
			],
		});

		expect(await firstRouterAccountAt(SIGNED_IN, "org-1", fetchImpl)).toEqual(
			new Date("2026-11-10T00:00:00Z"),
		);
		expect(calls[0]?.url).toEndWith("/v1/accounts");
		expect(calls[0]?.headers).toMatchObject({
			authorization: "Bearer token",
			"x-superset-organization-id": "org-1",
		});
	});

	test("is null with no accounts, a refusal, or no sign-in", async () => {
		expect(
			await firstRouterAccountAt(
				SIGNED_IN,
				"org-1",
				answering(200, { accounts: [] }).fetchImpl,
			),
		).toBeNull();
		expect(
			await firstRouterAccountAt(
				SIGNED_IN,
				"org-1",
				answering(401, {}).fetchImpl,
			),
		).toBeNull();
		const { calls, fetchImpl } = answering(200, { accounts: [] });
		expect(
			await firstRouterAccountAt(new Headers(), "org-1", fetchImpl),
		).toBeNull();
		expect(calls).toEqual([]);
	});

	test("is null when the router cannot be reached", async () => {
		const failing = (async () => {
			throw new Error("offline");
		}) as unknown as typeof fetch;
		expect(await firstRouterAccountAt(SIGNED_IN, "org-1", failing)).toBeNull();
	});
});
