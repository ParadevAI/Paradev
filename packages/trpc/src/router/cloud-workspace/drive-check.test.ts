import { afterEach, describe, expect, spyOn, test } from "bun:test";
import * as Sentry from "@sentry/core";
import { checkDrivesExist, type DriveCheckDeps } from "./drive-check";

const NOW = Date.parse("2026-12-11T07:00:00Z");
const OLD = "a".repeat(64);
const NEW = "b".repeat(64);

const deps = (driveNames: string[]): DriveCheckDeps => ({
	workspaceDrives: async (createdBefore) => {
		expect(createdBefore.getTime()).toBe(NOW - 60 * 60 * 1000);
		return [
			{ id: "ws-kept", drive: "wsd-kept" },
			{ id: "ws-lost", drive: "wsd-lost" },
		];
	},
	environments: async () => [
		{ region: "sfo1", bundleSha: OLD, version: 2 },
		{ region: "iad1", bundleSha: OLD, version: 1 },
	],
	currentBundleSha: async () => NEW,
	driveNames: async () => driveNames,
	now: () => NOW,
});

let capture: ReturnType<typeof spyOn<typeof Sentry, "captureMessage">>;
afterEach(() => capture?.mockRestore());

describe("checkDrivesExist", () => {
	test("reports each missing workspace drive and agent-tools drive, and needs the newest bundle's agents only where drive workspaces run", async () => {
		capture = spyOn(Sentry, "captureMessage").mockImplementation(() => "");
		const result = await checkDrivesExist(
			deps([
				"wsd-kept",
				"agent-tools-sfo1-aaaaaaaaaaaa",
				"agent-tools-iad1-aaaaaaaaaaaa",
			]),
		);
		expect(result).toEqual({
			workspaceDrives: 2,
			workspaceDrivesMissing: 1,
			agentDrives: 3,
			agentDrivesMissing: 1,
		});
		expect(capture).toHaveBeenCalledTimes(1);
		expect(capture.mock.calls[0]?.[1]).toMatchObject({
			level: "error",
			extra: {
				missingWorkspaceIds: ["ws-lost"],
				missingAgentDrives: ["agent-tools-sfo1-bbbbbbbbbbbb"],
			},
		});
	});

	test("sends nothing when every drive exists", async () => {
		capture = spyOn(Sentry, "captureMessage").mockImplementation(() => "");
		await checkDrivesExist(
			deps([
				"wsd-kept",
				"wsd-lost",
				"agent-tools-sfo1-aaaaaaaaaaaa",
				"agent-tools-sfo1-bbbbbbbbbbbb",
				"agent-tools-iad1-aaaaaaaaaaaa",
			]),
		);
		expect(capture).not.toHaveBeenCalled();
	});
});
