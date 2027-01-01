import { expect, test } from "bun:test";
import { isMissingWorkspaceHost } from "./isMissingWorkspaceHost";

test("a device link can show zero results only after the roster confirms the device is missing", () => {
	const scope = {
		machineId: "local",
		hosts: [{ machineId: "remote" }],
		settled: true,
		scopedHostId: "removed",
	};
	expect(isMissingWorkspaceHost(scope)).toBe(true);
	expect(isMissingWorkspaceHost({ ...scope, settled: false })).toBe(false);
	for (const scopedHostId of ["local", "remote", null, undefined]) {
		expect(isMissingWorkspaceHost({ ...scope, scopedHostId })).toBe(false);
	}
});
