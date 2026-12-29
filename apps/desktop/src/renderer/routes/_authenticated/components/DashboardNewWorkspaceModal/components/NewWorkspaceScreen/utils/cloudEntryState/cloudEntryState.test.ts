import { expect, mock, test } from "bun:test";
import {
	cloudEntryState,
	cloudSendState,
	retriedCloudAccess,
	selectCloud,
} from "./cloudEntryState";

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
	).toBe("denied");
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
	).toBe("denied");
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
	const callbacks = { onRetry: mock(), onDenied: mock(), onUpgrade: mock() };
	expect(selectCloud("error", callbacks)).toBe(false);
	expect(callbacks.onRetry).toHaveBeenCalledTimes(1);
	expect(callbacks.onUpgrade).not.toHaveBeenCalled();
	expect(selectCloud("locked", callbacks)).toBe(false);
	expect(callbacks.onUpgrade).toHaveBeenCalledTimes(1);
	expect(selectCloud("available", callbacks)).toBe(true);
	expect(selectCloud("checking", callbacks)).toBe(false);
});

test("a denied Cloud link retains the URL destination when the paywall opens", () => {
	const callbacks = {
		onRetry: mock(),
		onDenied: mock(),
		onUpgrade: mock(),
		fromLink: true,
	};
	expect(selectCloud("locked", callbacks)).toBe(true);
	expect(callbacks.onUpgrade).toHaveBeenCalledTimes(1);
	expect(callbacks.onRetry).not.toHaveBeenCalled();
});

const forbidden = { isSuccess: false, error: { data: { code: "FORBIDDEN" } } };
const free = {
	isSuccess: true,
	data: { organizationId: "org", plan: null, status: null },
};

test("a recovered Free denial opens Pro on the first retry", () => {
	const actions = { onRetry: mock(), onUpgrade: mock(), onDenied: mock() };
	expect(selectCloud(retriedCloudAccess("org", forbidden, free), actions)).toBe(
		false,
	);
	expect(actions.onUpgrade).toHaveBeenCalledTimes(1);
	expect(actions.onRetry).not.toHaveBeenCalled();
});

test("a denied paid workspace explains the missing grant without offering an upgrade", () => {
	const paid = {
		isSuccess: true,
		data: { organizationId: "org", plan: "pro", status: "active" },
	};
	const actions = { onRetry: mock(), onUpgrade: mock(), onDenied: mock() };
	expect(selectCloud(retriedCloudAccess("org", forbidden, paid), actions)).toBe(
		false,
	);
	expect(actions.onDenied).toHaveBeenCalledTimes(1);
	expect(actions.onUpgrade).not.toHaveBeenCalled();
	expect(actions.onRetry).not.toHaveBeenCalled();
});

test("a retry cannot paywall from another organization or a failed plan refresh", () => {
	expect(retriedCloudAccess("other", forbidden, free)).toBe("error");
	expect(
		retriedCloudAccess("org", forbidden, { ...free, isSuccess: false }),
	).toBe("error");
});

test("a saved Cloud send waits for a plan after a denial, then offers Pro without waiting for setup", () => {
	const access = (plan: "free" | undefined) =>
		cloudEntryState({ plan, available: false, failed: false });
	expect(cloudSendState(access(undefined), false)).toBe("checking");
	expect(cloudSendState(access("free"), true)).toBe("locked");
});
