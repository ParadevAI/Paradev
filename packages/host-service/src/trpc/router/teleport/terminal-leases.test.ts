import { expect, test } from "bun:test";
import { TerminalLeases } from "./terminal-leases";

test("an abandoned handoff returns to the source and a late claim fails", async () => {
	const leases = new TerminalLeases(1);
	const { promise, resolve } = Promise.withResolvers<void>();
	const id = leases.hold("one", resolve);
	await promise;
	expect(leases.take("one", id)).toBe(false);
});
test("a handoff can only be claimed once by the matching desktop", () => {
	const leases = new TerminalLeases();
	const id = leases.hold("one", () => {
		throw new Error("unexpected resume");
	});
	expect(leases.take("one", "wrong")).toBe(false);
	expect(leases.take("one", id)).toBe(true);
	expect(leases.take("one", id)).toBe(false);
});
