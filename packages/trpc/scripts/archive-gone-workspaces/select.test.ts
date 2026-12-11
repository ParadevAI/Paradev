import { describe, expect, test } from "bun:test";
import { EXPIRY_MARGIN_MS, type GoneCandidate, goneVerdict } from "./select";

const NOW = Date.parse("2026-12-11T00:00:00Z");
const gone: GoneCandidate = {
	status: "asleep",
	version: 1,
	deletedAt: null,
	workspaceDrive: null,
	box: { status: "stopped", snapshotId: "snap_1" },
	snapshot: {
		status: "created",
		expiresAt: new Date(NOW - EXPIRY_MARGIN_MS - 1),
	},
};

describe("goneVerdict", () => {
	test("archives an asleep or failed v1 row whose snapshot is expired, deleted or not created", () => {
		expect(goneVerdict(gone, NOW)).toEqual({
			archive: true,
			reason: "snapshot expired",
		});
		expect(
			goneVerdict({ ...gone, status: "failed", snapshot: null }, NOW),
		).toEqual({
			archive: true,
			reason: "snapshot deleted",
		});
		expect(
			goneVerdict(
				{ ...gone, snapshot: { status: "deleted", expiresAt: undefined } },
				NOW,
			).reason,
		).toBe("snapshot deleted");
		expect(
			goneVerdict(
				{ ...gone, snapshot: { status: "expired", expiresAt: undefined } },
				NOW,
			).archive,
		).toBe(true);
	});

	test.each<[string, Partial<GoneCandidate>]>([
		["awake", { status: "awake" }],
		["provisioning", { status: "provisioning" }],
		["box running", { box: { status: "running", snapshotId: "snap_1" } }],
		[
			"box snapshotting",
			{ box: { status: "snapshotting", snapshotId: "snap_1" } },
		],
		["not a live v1 row", { version: 2 }],
		["not a live v1 row", { deletedAt: new Date(NOW) }],
		["has a drive", { workspaceDrive: "drive-ws-1" }],
		[
			"snapshot expired less than 24 h ago",
			{ snapshot: { status: "created", expiresAt: new Date(NOW - 1) } },
		],
		["box not found", { box: null }],
		[
			"box has no snapshot",
			{ box: { status: "stopped", snapshotId: undefined } },
		],
		["snapshot not read", { snapshot: undefined }],
		[
			"snapshot live",
			{ snapshot: { status: "created", expiresAt: new Date(NOW + 1) } },
		],
		[
			"snapshot live",
			{ snapshot: { status: "created", expiresAt: undefined } },
		],
	])("keeps a row when %s", (reason, change) => {
		expect(goneVerdict({ ...gone, ...change }, NOW)).toEqual({
			archive: false,
			reason,
		});
	});
});
