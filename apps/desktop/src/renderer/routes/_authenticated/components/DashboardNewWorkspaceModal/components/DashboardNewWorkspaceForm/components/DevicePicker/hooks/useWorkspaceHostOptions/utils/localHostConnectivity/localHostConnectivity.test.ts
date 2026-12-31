import { describe, expect, test } from "bun:test";
import { localHostConnectivity } from "./localHostConnectivity";

const base = { organizationId: "org", machineId: "mac", settled: true };
const row = { organizationId: "org", machineId: "mac", isOnline: true };

describe("localHostConnectivity", () => {
	test("a device that never registered is offline once the roster settles", () => {
		expect(localHostConnectivity({ ...base, hosts: [] })).toBe(false);
	});

	test("is unknown while the roster or the device id loads", () => {
		expect(
			localHostConnectivity({ ...base, hosts: [], settled: false }),
		).toBeNull();
		expect(
			localHostConnectivity({ ...base, hosts: [], machineId: null }),
		).toBeNull();
	});

	test("follows the device's own row in the active organization", () => {
		expect(localHostConnectivity({ ...base, hosts: [row] })).toBe(true);
		expect(
			localHostConnectivity({
				...base,
				hosts: [{ ...row, organizationId: "other" }],
			}),
		).toBe(false);
	});
});
