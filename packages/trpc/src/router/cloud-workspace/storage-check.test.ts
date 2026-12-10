import { describe, expect, mock, test } from "bun:test";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SavedBoxRead } from "../../lib/sandbox";
import {
	checkSavedBoxes,
	MAX_FAILS_PER_RUN,
	type StorageCheckDeps,
	savedBoxesWhere,
} from "./storage-check";

const savedBox = (n: number) => ({
	id: `ws_${n}`,
	organizationId: "org_1",
	providerSandboxId: `ws-box${n}`,
});
const deleted: SavedBoxRead = {
	status: "stopped",
	snapshotId: "snap_1",
	snapshotStatus: "deleted",
};

function deps(
	boxes: number,
	read: StorageCheckDeps["readSavedBox"],
	now: StorageCheckDeps["now"] = () => 0,
) {
	const fail = mock<StorageCheckDeps["fail"]>(async () => {});
	return {
		fail,
		deps: {
			savedBoxes: async () =>
				Array.from({ length: boxes }, (_, i) => savedBox(i + 1)),
			readSavedBox: read,
			fail,
			now,
		},
	};
}

describe("checkSavedBoxes", () => {
	test("fails a row only when two reads find its stopped box's snapshot deleted; a 404 or an error fails nothing", async () => {
		let reads = 0;
		const { deps: d, fail } = deps(6, async (name) => {
			if (name === "ws-box1") return deleted;
			if (name === "ws-box2") return null;
			if (name === "ws-box3") throw new Error("listing failed");
			if (name === "ws-box4") return { ...deleted, status: "running" };
			if (name === "ws-box5")
				return reads++ === 0 ? deleted : { ...deleted, snapshotId: "snap_2" };
			throw Object.assign(new Error("slow down"), {
				response: { status: 429 },
			});
		});

		const counts = await checkSavedBoxes(d);

		expect(counts).toMatchObject({
			expired: 1,
			missing: 1,
			errors: 1,
			unsure: 2,
			rateLimited: 1,
			failed: 1,
			aborted: false,
		});
		expect(fail.mock.calls.map(([args]) => [args.box, args.reason])).toEqual([
			["ws-box1", "snapshot_expired"],
		]);
	});

	test("more deleted snapshots than the cap fails none", async () => {
		const { deps: d, fail } = deps(MAX_FAILS_PER_RUN + 1, async () => deleted);
		expect(await checkSavedBoxes(d)).toMatchObject({
			expired: MAX_FAILS_PER_RUN + 1,
			failed: 0,
			aborted: true,
		});
		expect(fail).not.toHaveBeenCalled();
	});

	test("rows past the time budget are counted as not reached", async () => {
		let clock = 0;
		const { deps: d } = deps(
			10,
			async () => {
				clock += 100_000;
				return { status: "stopped", snapshotStatus: "created" };
			},
			() => clock,
		);
		const counts = await checkSavedBoxes(d);
		expect(counts.saved + counts.notReached).toBe(10);
		expect(counts.notReached).toBeGreaterThan(0);
	});

	test("selects asleep version 1 rows by their version", () => {
		const query = new PgDialect().sqlToQuery(
			savedBoxesWhere as Parameters<PgDialect["sqlToQuery"]>[0],
		);
		expect(query.sql).toContain('"version" = $');
		expect(query.sql).not.toContain('"drive_name"');
	});
});
