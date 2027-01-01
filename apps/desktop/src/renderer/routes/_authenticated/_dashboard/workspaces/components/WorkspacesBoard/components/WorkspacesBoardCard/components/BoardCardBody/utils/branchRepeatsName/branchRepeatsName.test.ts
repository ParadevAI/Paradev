import { expect, test } from "bun:test";
import { branchRepeatsName } from "./branchRepeatsName";

test("a branch made from the name repeats it, with or without a prefix", () => {
	const name = "Rename host settings tabs";
	expect(branchRepeatsName({ name, branch: "rename-host-settings-tabs" })).toBe(
		true,
	);
	expect(
		branchRepeatsName({ name, branch: "kiet/rename-host-settings-tabs" }),
	).toBe(true);
});

test("a branch cut short at a whole word still repeats the name", () => {
	expect(
		branchRepeatsName({
			name: "Triage the Sentry spike in host-service",
			branch: "kiet/triage-the-sentry-spike",
		}),
	).toBe(true);
});

test("a branch that says more than the name does not repeat it", () => {
	expect(branchRepeatsName({ name: "Fix", branch: "kiet/fix-login-bug" })).toBe(
		false,
	);
	expect(
		branchRepeatsName({ name: "Nightly audit", branch: "audit-2026-12" }),
	).toBe(false);
	expect(
		branchRepeatsName({ name: "Rename hosts", branch: "kiet/rename-host" }),
	).toBe(false);
});

test("a one-word branch repeats the name only when it is the whole name", () => {
	expect(branchRepeatsName({ name: "Main", branch: "main" })).toBe(true);
	expect(
		branchRepeatsName({ name: "Main checkout cleanup", branch: "main" }),
	).toBe(false);
});
