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
const verdict = (change: Partial<GoneCandidate>) =>
	goneVerdict({ ...gone, ...change }, NOW);

describe("goneVerdict", () => {
	test("archives a created snapshot more than 24 h past its expiry", () => {
		expect(verdict({})).toEqual({ archive: true, reason: "snapshot expired" });
	});

	test("archives a snapshot Vercel answers 404 for", () => {
		expect(verdict({ snapshot: null })).toEqual({
			archive: true,
			reason: "snapshot deleted",
		});
	});

	test("archives a snapshot Vercel reports deleted", () => {
		expect(
			verdict({ snapshot: { status: "deleted", expiresAt: undefined } }),
		).toEqual({ archive: true, reason: "snapshot deleted" });
	});

	test("archives a row whose saved box Vercel answers 404 for", () => {
		expect(verdict({ box: null })).toEqual({
			archive: true,
			reason: "box gone",
		});
	});

	test("archives a failed row as well as an asleep one", () => {
		expect(verdict({ status: "failed" }).archive).toBe(true);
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
			"box has no snapshot",
			{ box: { status: "stopped", snapshotId: undefined } },
		],
		["snapshot not read", { snapshot: undefined }],
		[
			"snapshot failed",
			{ snapshot: { status: "failed", expiresAt: undefined } },
		],
		[
			"snapshot expired less than 24 h ago",
			{ snapshot: { status: "created", expiresAt: new Date(NOW - 1) } },
		],
		[
			"snapshot live",
			{ snapshot: { status: "created", expiresAt: new Date(NOW + 1) } },
		],
		[
			"snapshot live",
			{ snapshot: { status: "created", expiresAt: undefined } },
		],
	])("keeps a row when %s", (reason, change) => {
		expect(verdict(change)).toEqual({ archive: false, reason });
	});
});
