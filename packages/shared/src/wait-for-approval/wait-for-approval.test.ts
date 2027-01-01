import { expect, mock, test } from "bun:test";
import { waitForApproval } from "./wait-for-approval";

const base = { intervalMs: 0, signal: new AbortController().signal };

test("keeps polling a pending sign-in until it is approved", async () => {
	const answers = [false, false, true];
	const isApproved = mock(async () => answers.shift() ?? false);
	expect(await waitForApproval({ ...base, isApproved })).toBe("approved");
	expect(isApproved).toHaveBeenCalledTimes(3);
});

test("stops polling once aborted", async () => {
	const controller = new AbortController();
	const isApproved = mock(async () => {
		controller.abort();
		return false;
	});
	await expect(
		waitForApproval({ ...base, isApproved, signal: controller.signal }),
	).rejects.toBeDefined();
	expect(isApproved).toHaveBeenCalledTimes(1);
});

test("an approval that arrives after the wait was aborted does not count", async () => {
	const controller = new AbortController();
	const isApproved = mock(async () => {
		controller.abort();
		return true;
	});
	await expect(
		waitForApproval({ ...base, isApproved, signal: controller.signal }),
	).rejects.toBeDefined();
});

test("only a retryable failure keeps the wait going", async () => {
	const dropped = new Error("connection dropped");
	const refused = new Error("refused");
	const failures = [dropped, refused];
	const isApproved = mock(async () => {
		throw failures.shift();
	});
	await expect(
		waitForApproval({
			...base,
			isApproved,
			isRetryable: (error) => error === dropped,
		}),
	).rejects.toBe(refused);
	expect(isApproved).toHaveBeenCalledTimes(2);
});

test("a code nobody approves expires", async () => {
	expect(
		await waitForApproval({
			...base,
			intervalMs: 1,
			lifetimeMs: 5,
			isApproved: async () => false,
		}),
	).toBe("expired");
});
