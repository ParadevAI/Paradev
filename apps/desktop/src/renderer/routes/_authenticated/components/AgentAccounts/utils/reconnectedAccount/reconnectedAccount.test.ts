import { describe, expect, test } from "bun:test";
import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import { reconnectedAccount } from "./reconnectedAccount";

const account = (over: Partial<RouterAccount>): RouterAccount =>
	({
		id: "old",
		agent: "claude",
		kind: "subscription",
		status: "ok",
		isDefault: false,
		priority: 1,
		...over,
	}) as RouterAccount;

const signedOut = account({ status: "expired", isDefault: true });

describe("reconnectedAccount", () => {
	test("finds the new account of the same agent and kind", () => {
		const fresh = account({ id: "new", priority: 3 });
		expect(
			reconnectedAccount(signedOut, new Set(["old", "other"]), [
				signedOut,
				account({ id: "other", priority: 2 }),
				account({ id: "codex", agent: "codex" }),
				account({ id: "key", kind: "api_key" }),
				fresh,
			]),
		).toBe(fresh);
	});

	test("is null when the router renewed the signed-out account in place", () => {
		expect(
			reconnectedAccount(signedOut, new Set(["old"]), [account({ id: "old" })]),
		).toBeNull();
	});

	test("is null when the sign-in added nothing usable", () => {
		expect(
			reconnectedAccount(signedOut, new Set(["old"]), [
				signedOut,
				account({ id: "new", status: "revoked" }),
			]),
		).toBeNull();
	});
});
