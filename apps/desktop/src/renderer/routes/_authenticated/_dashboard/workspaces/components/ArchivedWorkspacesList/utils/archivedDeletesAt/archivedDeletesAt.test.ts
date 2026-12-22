import { describe, expect, test } from "bun:test";
import { archivedDeletesAt } from "./archivedDeletesAt";

const HOUR_MS = 60 * 60 * 1000;
const local = {
	id: "ws-1",
	archivedAt: 1_000,
	archiveReason: "user",
	hostType: "local-device",
} as const;

describe("archivedDeletesAt", () => {
	test("adds this device's retention to the archive time", () => {
		expect(archivedDeletesAt(local, { hours: 24 })).toBe(1_000 + 24 * HOUR_MS);
	});

	test("uses the retention the workspace was archived under", () => {
		expect(
			archivedDeletesAt(local, {
				hours: 24,
				overrides: [{ id: "ws-1", archivedAt: 1_000, hours: 72 }],
			}),
		).toBe(1_000 + 72 * HOUR_MS);
	});

	test("is unknown for another device, the cloud, and a deleted record", () => {
		const retention = { hours: 24 };
		expect(
			archivedDeletesAt({ ...local, hostType: "remote-device" }, retention),
		).toBeNull();
		expect(
			archivedDeletesAt({ ...local, hostType: "cloud" }, retention),
		).toBeNull();
		expect(
			archivedDeletesAt({ ...local, archiveReason: "deleted" }, retention),
		).toBeNull();
		expect(archivedDeletesAt(local, { hours: null })).toBeNull();
	});
});
