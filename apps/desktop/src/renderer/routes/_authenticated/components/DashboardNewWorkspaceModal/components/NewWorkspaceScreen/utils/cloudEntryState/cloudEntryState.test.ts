import { expect, mock, test } from "bun:test";
import { cloudEntryState, selectCloud } from "./cloudEntryState";

test("only a confirmed Free plan without Cloud shows the upgrade", () => {
	expect(
		cloudEntryState({ plan: "free", available: false, failed: false }),
	).toBe("locked");
});

test("a Cloud entitlement works independently of the plan label", () => {
	expect(
		cloudEntryState({ plan: "free", available: true, failed: false }),
	).toBe("available");
});

test("a paid plan is not upsold when the availability check returns false", () => {
	expect(
		cloudEntryState({ plan: "pro", available: false, failed: false }),
	).toBe("error");
});

test("an unresolved plan does not show an upgrade", () => {
	expect(
		cloudEntryState({ plan: undefined, available: false, failed: false }),
	).toBe("checking");
});

test("a failed lookup offers a retry", () => {
	expect(
		cloudEntryState({ plan: "free", available: undefined, failed: true }),
	).toBe("error");
});

test("a paid plan waits for Cloud access and cannot override a denied grant", () => {
	expect(
		cloudEntryState({
			plan: "enterprise",
			available: undefined,
			failed: false,
		}),
	).toBe("checking");
	expect(
		cloudEntryState({ plan: "enterprise", available: false, failed: false }),
	).toBe("error");
	expect(
		cloudEntryState({ plan: "enterprise", available: true, failed: false }),
	).toBe("available");
});

test("a stale denial on a failed refresh never prompts for an upgrade", () => {
	expect(
		cloudEntryState({ plan: "free", available: false, failed: true }),
	).toBe("error");
});

test("only a confirmed denial offers Pro and a failed check can be retried", () => {
	const callbacks = { onRetry: mock(), onUpgrade: mock() };
	expect(selectCloud("error", callbacks)).toBe(false);
	expect(callbacks.onRetry).toHaveBeenCalledTimes(1);
	expect(callbacks.onUpgrade).not.toHaveBeenCalled();
	expect(selectCloud("locked", callbacks)).toBe(false);
	expect(callbacks.onUpgrade).toHaveBeenCalledTimes(1);
	expect(selectCloud("available", callbacks)).toBe(true);
	expect(selectCloud("checking", callbacks)).toBe(false);
});

test("a denied Cloud link retains the URL destination when the paywall opens", () => {
	const callbacks = { onRetry: mock(), onUpgrade: mock(), fromLink: true };
	expect(selectCloud("locked", callbacks)).toBe(true);
	expect(callbacks.onUpgrade).toHaveBeenCalledTimes(1);
	expect(callbacks.onRetry).not.toHaveBeenCalled();
});
