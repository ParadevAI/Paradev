import { describe, expect, test } from "bun:test";
import {
	cloudAccessFromFlags,
	gatedMachineSizesFromFlags,
	workspaceDriveGbFromFlags,
} from "./entitlements";

const on = { planId: null };

describe("cloudAccessFromFlags", () => {
	test("cloud is on only while the plan carries the cloud_access feature", () => {
		expect(cloudAccessFromFlags({ cloud_access: on })).toBe(true);
		expect(cloudAccessFromFlags({ pro_access: on })).toBe(false);
		expect(cloudAccessFromFlags(undefined)).toBe(false);
	});
});

describe("gatedMachineSizesFromFlags", () => {
	test("a size above large is offered only while its Autumn feature is on", () => {
		expect(gatedMachineSizesFromFlags({ pro_access: on })).toEqual([]);
		expect(gatedMachineSizesFromFlags({ machine_size_xlarge: on })).toEqual([
			"xlarge",
		]);
		expect(gatedMachineSizesFromFlags(undefined)).toEqual([]);
	});
});

describe("workspaceDriveGbFromFlags", () => {
	test("the largest drive feature wins, and none leaves the size unset", () => {
		expect(
			workspaceDriveGbFromFlags({
				workspace_drive_50gb: on,
				workspace_drive_250gb: on,
			}),
		).toBe(250);
		expect(workspaceDriveGbFromFlags({ pro_access: on })).toBeNull();
	});
});
