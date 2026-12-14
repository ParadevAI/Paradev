import { expect, test } from "bun:test";
import { isTerminalReserved, reserveTerminal } from "./reserved-terminals";

test("a reservation ends on release", () => {
	const release = reserveTerminal("term-released", 60_000);
	expect(isTerminalReserved("term-released")).toBe(true);
	release();
	expect(isTerminalReserved("term-released")).toBe(false);
});

test("a reservation ends on its own after its time", async () => {
	reserveTerminal("term-expired", 1);
	await Bun.sleep(5);
	expect(isTerminalReserved("term-expired")).toBe(false);
});

test("releasing an old reservation keeps the newer one", () => {
	const releaseOld = reserveTerminal("term-renewed", 60_000);
	const releaseNew = reserveTerminal("term-renewed", 60_000);
	releaseOld();
	expect(isTerminalReserved("term-renewed")).toBe(true);
	releaseNew();
});
