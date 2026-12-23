import { expect, test } from "bun:test";
import { stepChecks } from "./step-checks";

test("the two checks asked together share one read, and the next pair reads again", async () => {
	let reads = 0;
	const checks = stepChecks(async () => {
		reads++;
		return { superseded: false, spent: 10 * reads };
	});
	expect(
		await Promise.all([checks.isSuperseded(), checks.spentToday()]),
	).toEqual([false, 10]);
	expect(
		await Promise.all([checks.isSuperseded(), checks.spentToday()]),
	).toEqual([false, 20]);
	expect(reads).toBe(2);
});

test("a read started ahead answers the next pair of checks, and the pair after reads again", async () => {
	let reads = 0;
	const checks = stepChecks(async () => {
		reads++;
		return { superseded: false, spent: 10 * reads };
	});
	checks.readAhead();
	await Promise.resolve();
	expect(reads).toBe(1);
	expect(
		await Promise.all([checks.isSuperseded(), checks.spentToday()]),
	).toEqual([false, 10]);
	expect(await checks.spentToday()).toBe(20);
	expect(reads).toBe(2);
});
