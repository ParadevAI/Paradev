import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { routeStatePath, syncRouteState } from "./route-state";
import type { RouterAccount } from "./types";

function account(
	agent: RouterAccount["agent"],
	status: RouterAccount["status"],
): RouterAccount {
	return {
		id: crypto.randomUUID(),
		agent,
		kind: "subscription",
		provider: "anthropic",
		label: null,
		email: null,
		plan: null,
		hint: "…abcd",
		isDefault: true,
		priority: 0,
		status,
		statusDetail: null,
		quota: [],
		quotaAt: null,
		expiresAt: null,
		lastUsedAt: null,
		createdAt: new Date(0).toISOString(),
	};
}

describe("syncRouteState", () => {
	test("routes an agent while it has an account that can still sign in, and clears the rest", async () => {
		const home = mkdtempSync(join(tmpdir(), "route-state-"));
		await syncRouteState(
			[
				account("claude", "limit_reached"),
				account("codex", "expired"),
				account("pdev", "ok"),
			],
			"https://router.test",
			home,
		);
		expect(readFileSync(routeStatePath("claude", home), "utf8")).toBe(
			"https://router.test",
		);
		expect(readFileSync(routeStatePath("codex", home), "utf8")).toBe("");

		await syncRouteState([], "https://router.test", home);
		expect(readFileSync(routeStatePath("claude", home), "utf8")).toBe("");
	});
});
