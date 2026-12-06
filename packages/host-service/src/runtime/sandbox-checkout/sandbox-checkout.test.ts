import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { awaitSandboxCheckout } from "./sandbox-checkout";

const readyPath = () => join(mkdtempSync(join(tmpdir(), "checkout-")), "ready");
const waiting = { sandbox: true, failed: () => false, pollMs: 1 };

test("a host that is not a box never waits", async () => {
	expect(
		await awaitSandboxCheckout({ sandbox: false, readyPath: "/nowhere" }),
	).toBe(true);
});

test("waits until the boot runner marks the checkout ready", async () => {
	const path = readyPath();
	setTimeout(() => writeFileSync(path, ""), 5);
	expect(await awaitSandboxCheckout({ ...waiting, readyPath: path })).toBe(
		true,
	);
});

test("stops at once when the clone failed, instead of waiting out the timeout", async () => {
	const result = awaitSandboxCheckout({
		...waiting,
		readyPath: readyPath(),
		failed: () => true,
		timeoutMs: 60_000,
	});
	expect(await result).toBe(false);
});

test("gives up after the timeout so a create still runs", async () => {
	expect(
		await awaitSandboxCheckout({
			...waiting,
			readyPath: readyPath(),
			timeoutMs: 0,
		}),
	).toBe(false);
});
