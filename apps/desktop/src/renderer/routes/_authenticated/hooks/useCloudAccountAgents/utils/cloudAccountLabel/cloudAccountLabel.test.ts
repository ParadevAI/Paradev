import { expect, test } from "bun:test";
import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import { cloudAccountLabel } from "./cloudAccountLabel";

const claude = { id: "claude", label: "Claude", builtIn: false };
const account = (over: Partial<RouterAccount>) =>
	({
		agent: "claude",
		label: null,
		email: null,
		isDefault: false,
		status: "ok",
		...over,
	}) as RouterAccount;

test("an account added in settings sets the agent up for cloud", () => {
	expect(cloudAccountLabel(claude, [])).toBeNull();
	expect(cloudAccountLabel(claude, [account({ agent: "codex" })])).toBeNull();
	expect(cloudAccountLabel(claude, [account({})])).toBe("Claude");
	expect(
		cloudAccountLabel(claude, [
			account({ label: "Home" }),
			account({ label: "Work", isDefault: true }),
		]),
	).toBe("Work");
});

test("an account that can no longer sign in does not count", () => {
	expect(
		cloudAccountLabel(claude, [
			account({ status: "revoked", isDefault: true }),
		]),
	).toBeNull();
});

test("the cloud account is named and ordered as on the Usage page", () => {
	expect(
		cloudAccountLabel(claude, [
			account({ label: "late", email: "late@example.com", priority: 2 }),
			account({ label: "first", email: "first@example.com", priority: 1 }),
		]),
	).toBe("first@example.com");
});
