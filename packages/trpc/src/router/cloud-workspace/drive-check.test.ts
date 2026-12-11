import { afterEach, describe, expect, spyOn, test } from "bun:test";
import * as Sentry from "@sentry/core";
import { checkDrivesExist, type DriveCheckDeps } from "./drive-check";

const NOW = Date.parse("2026-12-11T07:00:00Z");
const PINNED = "a".repeat(64);
const TODAY = "b".repeat(64);
const IMAGE = "superset-hostsvc";
const TEMPLATE = "tpl-1dcfb8ac-39b6bdb9-sfo1";

const deps = (driveNames: string[]): DriveCheckDeps => ({
	workspaces: async (createdBefore) => {
		expect(createdBefore.getTime()).toBe(NOW - 60 * 60 * 1000);
		const at = (region: string, sourceRef = IMAGE) => ({
			region,
			bundleSha: PINNED,
			sourceRef,
		});
		return [
			{ id: "ws-kept", drive: "drive-ws-kept", ...at("sfo1") },
			{ id: "ws-lost", drive: "drive-ws-lost", ...at("sfo1") },
			{ id: "ws-saved-box", drive: null, ...at("iad1") },
			// Its environment is archived, so only the row asks for fra1's drive.
			{ id: "ws-archived-env", drive: null, ...at("fra1") },
		];
	},
	environments: async () => [
		{ region: "sfo1", bundleSha: PINNED, sourceRef: TEMPLATE },
		{ region: "iad1", bundleSha: PINNED, sourceRef: IMAGE },
	],
	currentBundleSha: async () => TODAY,
	driveNames: async () => driveNames,
	now: () => NOW,
});

let capture: ReturnType<typeof spyOn<typeof Sentry, "captureMessage">>;
afterEach(() => capture?.mockRestore());

describe("checkDrivesExist", () => {
	test("asks for the agent-tools drive each box mounts: today's bundle for a drive or template source, else the pinned one", async () => {
		capture = spyOn(Sentry, "captureMessage").mockImplementation(() => "");
		const result = await checkDrivesExist(
			deps([
				"drive-ws-kept",
				"agent-tools-sfo1-bbbbbbbbbbbb",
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
				missingAgentDrives: ["agent-tools-fra1-aaaaaaaaaaaa"],
			},
		});
	});

	test("sends nothing when every drive exists, and never asks for a template environment's pinned bundle", async () => {
		capture = spyOn(Sentry, "captureMessage").mockImplementation(() => "");
		await checkDrivesExist(
			deps([
				"drive-ws-kept",
				"drive-ws-lost",
				"agent-tools-sfo1-bbbbbbbbbbbb",
				"agent-tools-iad1-aaaaaaaaaaaa",
				"agent-tools-fra1-aaaaaaaaaaaa",
			]),
		);
		expect(capture).not.toHaveBeenCalled();
	});
});
