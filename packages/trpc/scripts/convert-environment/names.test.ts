import { expect, test } from "bun:test";
import { isSweepable, newRunId, scratchBox, scratchDrive } from "./names";

const ENV = "7e05dc3f-1111-4222-8333-444455556666";
const HOUR = 60 * 60 * 1000;

test("scratch names carry the environment, the run and the role", () => {
	const run = newRunId();
	expect(run).toMatch(/^[0-9a-z]{6}$/);
	expect(scratchBox(ENV, "k3f9q2", "src")).toBe("conv-7e05dc3f-k3f9q2-src");
	expect(scratchDrive(ENV, "k3f9q2", "sfo1")).toBe("conv-7e05dc3f-k3f9q2-sfo1");
	expect(scratchDrive(ENV, "k3f9q2", "sfo1", "chk")).toBe(
		"conv-7e05dc3f-k3f9q2-chk-sfo1",
	);
});

test("the sweep takes only scratch names past the minimum age", () => {
	const now = new Date(10 * HOUR);
	const old = new Date(7 * HOUR);
	expect(isSweepable("conv-7e05dc3f-k3f9q2-src", old, now, 2 * HOUR)).toBe(
		true,
	);
	expect(isSweepable("conv-7e05dc3f-k3f9q2-sfo1", old, now, 2 * HOUR)).toBe(
		true,
	);
	expect(
		isSweepable("conv-7e05dc3f-k3f9q2-src", new Date(9 * HOUR), now, 2 * HOUR),
	).toBe(false);
	for (const kept of [
		"tpl-7e05dc3f-0a1b2c3d-sfo1",
		"drive-ws-0c75598ec1e4419f8c654e79",
		"env-7e05dc3f",
		"conv-notanenv-k3f9q2-src",
	]) {
		expect(isSweepable(kept, old, now, 0)).toBe(false);
	}
});
