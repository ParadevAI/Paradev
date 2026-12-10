import { describe, expect, test } from "bun:test";
import {
	cloudWorkspacesFromFlags,
	gatedMachineSizesFromFlags,
} from "./entitlements";

const on = { planId: null };

describe("gatedMachineSizesFromFlags", () => {
	test("a size above large is offered only while its Autumn feature is on", () => {
		expect(gatedMachineSizesFromFlags({ pro_access: on })).toEqual([]);
		expect(gatedMachineSizesFromFlags({ machine_size_xlarge: on })).toEqual([
			"xlarge",
		]);
		expect(gatedMachineSizesFromFlags(undefined)).toEqual([]);
	});
});

describe("cloudWorkspacesFromFlags", () => {
	test("on while the cloud_access feature is on, from a plan or an add-on", () => {
		expect(cloudWorkspacesFromFlags({ cloud_access: on })).toBe(true);
		expect(
			cloudWorkspacesFromFlags({
				pro_access: { planId: "pro_v2" },
				cloud_access: { planId: "cloud_access_grant" },
			}),
		).toBe(true);
	});

	test("off on a plan without it, and with no customer", () => {
		expect(cloudWorkspacesFromFlags({ pro_access: on })).toBe(false);
		expect(cloudWorkspacesFromFlags(undefined)).toBe(false);
	});
});
