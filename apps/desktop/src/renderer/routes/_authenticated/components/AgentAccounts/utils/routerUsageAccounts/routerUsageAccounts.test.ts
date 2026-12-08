import { describe, expect, test } from "bun:test";
import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { mergeRouterAccounts, routerAccountId } from "./routerUsageAccounts";

const router = (over: Partial<RouterAccount>): RouterAccount =>
	({
		id: "a",
		agent: "claude",
		kind: "subscription",
		provider: "anthropic",
		label: "Work",
		email: null,
		plan: "max",
		hint: "…e3w0",
		isDefault: false,
		priority: 1,
		status: "ok",
		statusDetail: null,
		quota: [],
		quotaAt: null,
		expiresAt: null,
		lastUsedAt: null,
		createdAt: "2026-12-01T00:00:00.000Z",
		...over,
	}) as RouterAccount;

const local = { accountKey: "/home/.claude", isDefault: true } as UsageAccount;

describe("mergeRouterAccounts", () => {
	test("puts router accounts first in try order and clears the local default", () => {
		const rows = mergeRouterAccounts(
			"claude",
			[
				router({ id: "b", priority: 2 }),
				router({ id: "a", priority: 1, isDefault: true, status: "expired" }),
				router({ id: "c", agent: "codex" }),
			],
			[local],
			false,
		);
		expect(rows.map((row) => routerAccountId(row))).toEqual(["a", "b", null]);
		expect(rows[0]?.status).toBe("signed_out");
		expect(rows[0]?.isDefault).toBe(true);
		expect(rows[2]?.isDefault).toBe(false);
	});

	test("keeps local accounts as they are without router accounts", () => {
		expect(mergeRouterAccounts("claude", [], [local], false)).toEqual([local]);
	});

	test("the local login stays the default when the person chose it or no router account works", () => {
		const defaults = (status: RouterAccount["status"], localDefault: boolean) =>
			mergeRouterAccounts(
				"claude",
				[router({ isDefault: true, status })],
				[local],
				localDefault,
			).map((row) => row.isDefault);
		expect(defaults("ok", true)).toEqual([false, true]);
		expect(defaults("expired", false)).toEqual([false, true]);
		expect(defaults("ok", false)).toEqual([true, false]);
	});
});
