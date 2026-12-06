import { expect, test } from "bun:test";
import { parseBootStamps } from "@superset/shared/sandbox/boot-stamps";
import { createCheckoutWait, sandboxCheckoutEnded } from "./sandbox-checkout";

const log = (...phases: string[]) =>
	parseBootStamps(
		phases.map((phase, at) => `${1_700_000_000_000 + at} ${phase}`).join("\n"),
	);

test("only this boot's checkout counts: the last boot's end does not open the gate", () => {
	expect(
		sandboxCheckoutEnded(
			log("boot.start", "checkout.end", "boot.start", "checkout.start"),
		),
	).toBe(false);
});

test("a woken box whose checkout was skipped does not wait", () => {
	expect(
		sandboxCheckoutEnded(
			log("boot.start", "checkout.start", "checkout.skipped", "checkout.end"),
		),
	).toBe(true);
});

test("every caller shares one wait, which ends when the checkout does", async () => {
	let ended = false;
	let checks = 0;
	const wait = createCheckoutWait(
		() => {
			checks += 1;
			return ended;
		},
		60_000,
		1,
	);
	const first = wait();
	expect(wait()).toBe(first);
	ended = true;
	await first;
	const settled = checks;
	await wait();
	expect(checks).toBe(settled);
});

test("gives up after the timeout so a create still runs", async () => {
	await createCheckoutWait(() => false, 0, 1)();
});
