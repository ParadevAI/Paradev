import { describe, expect, test } from "bun:test";
import { appRouter } from "../../root";
import { SANDBOX_ALLOWED_PROCEDURES } from "./api-credential";

describe("SANDBOX_ALLOWED_PROCEDURES", () => {
	test("names only procedures the router has", () => {
		const procedures = new Set(Object.keys(appRouter._def.procedures));
		const unknown = [...SANDBOX_ALLOWED_PROCEDURES].filter(
			(path) => !procedures.has(path),
		);
		expect(unknown).toEqual([]);
	});

	test("never lets a box open a host to itself", () => {
		expect(SANDBOX_ALLOWED_PROCEDURES.has("host.setCloudWorkspaceAccess")).toBe(
			false,
		);
		expect(SANDBOX_ALLOWED_PROCEDURES.has("host.ensure")).toBe(false);
	});

	test("lets a box do what the automations CLI does", () => {
		for (const path of [
			"automation.archive",
			"automation.create",
			"automation.deleteArchived",
			"automation.get",
			"automation.getPrompt",
			"automation.list",
			"automation.listRuns",
			"automation.runNow",
			"automation.setEnabled",
			"automation.setGroup",
			"automation.setPrompt",
			"automation.unarchive",
			"automation.update",
		]) {
			expect(SANDBOX_ALLOWED_PROCEDURES.has(path)).toBe(true);
		}
	});

	test("lets a box publish usage and nothing else on the leaderboard", () => {
		const leaderboard = [...SANDBOX_ALLOWED_PROCEDURES].filter((path) =>
			path.startsWith("leaderboard."),
		);
		expect(leaderboard.sort()).toEqual([
			"leaderboard.participating",
			"leaderboard.publish",
		]);
	});
});
