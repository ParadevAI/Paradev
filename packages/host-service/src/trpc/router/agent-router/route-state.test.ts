import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	clearLocalDefault,
	localDefaultAgents,
	makeLocalDefault,
	routeStatePath,
	syncRouteState,
} from "./route-state";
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
			"org-1",
			home,
		);
		expect(readFileSync(routeStatePath("claude", "org-1", home), "utf8")).toBe(
			"https://router.test",
		);
		expect(readFileSync(routeStatePath("codex", "org-1", home), "utf8")).toBe(
			"",
		);

		await syncRouteState([], "https://router.test", "org-1", home);
		expect(readFileSync(routeStatePath("claude", "org-1", home), "utf8")).toBe(
			"",
		);
	});

	test("keeps organizations apart", async () => {
		const home = mkdtempSync(join(tmpdir(), "route-state-"));
		await syncRouteState(
			[account("claude", "ok")],
			"https://r.test",
			"a",
			home,
		);
		await syncRouteState([], "https://r.test", "b", home);
		expect(readFileSync(routeStatePath("claude", "a", home), "utf8")).toBe(
			"https://r.test",
		);
	});
});

test("a local default is recorded only over a router account", async () => {
	const home = mkdtempSync(join(tmpdir(), "route-state-"));
	await makeLocalDefault("claude", "org-1", home);
	expect(localDefaultAgents(home)).toEqual([]);
	await syncRouteState(
		[account("claude", "ok")],
		"https://r.test",
		"org-1",
		home,
	);
	await makeLocalDefault("claude", "org-1", home);
	expect(localDefaultAgents(home)).toEqual(["claude"]);
	await clearLocalDefault("claude", home);
	expect(localDefaultAgents(home)).toEqual([]);
});
