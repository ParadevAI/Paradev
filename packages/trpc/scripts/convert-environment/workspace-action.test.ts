import { expect, test } from "bun:test";
import {
	asleepMs,
	changedSince,
	decideWorkspaceAction,
	parseDuration,
	parseMinAsleep,
	savedBoxProblem,
	type WorkspaceActionInput,
} from "./workspace-action";

const BOX = {
	status: "stopped",
	persistent: true,
	asleepMs: 7_200_000,
	snapshot: "snap_a",
};
const MOVABLE: WorkspaceActionInput = {
	status: "asleep",
	failureReason: null,
	version: 1,
	region: "iad1",
	regionDrives: { found: true },
	box: BOX,
};
const GONE = { status: "failed", failureReason: "sandbox_gone" };

test.each([
	[{}, "MOVE"],
	[{ version: 2 }, "SKIP"],
	[{ status: "awake" }, "REFUSE"],
	[{ ...GONE }, "MOVE"],
	[{ status: "failed", failureReason: "create_failed" }, "REFUSE"],
	[{ ...GONE, box: null }, "REFUSE"],
	[{ ...GONE, box: { ...BOX, status: "running" } }, "REFUSE"],
	[{ ...GONE, box: { ...BOX, snapshotExpired: "2026-11-19" } }, "REFUSE"],
	[{ regionDrives: { found: false } }, "REFUSE"],
	[{ box: null }, "REFUSE"],
	[{ box: { ...BOX, persistent: false } }, "REFUSE"],
	[{ box: { ...BOX, status: "running" } }, "REFUSE"],
	[{ box: { ...BOX, snapshotExpired: "2026-11-19" } }, "REFUSE"],
	[{ box: { ...BOX, snapshot: undefined } }, "REFUSE"],
	[{ box: { ...BOX, asleepMs: 1_800_000 } }, "SKIP"],
] as [
	Partial<WorkspaceActionInput>,
	"MOVE" | "SKIP" | "REFUSE",
][])("%o → %s", (change, kind) => {
	expect(decideWorkspaceAction({ ...MOVABLE, ...change }).kind).toBe(kind);
});

test("changedSince names each way a wake can change the saved box", () => {
	const seen = { snapshot: "snap_a", updatedAt: 1000 };
	const box = {
		status: "stopped",
		currentSnapshotId: "snap_a",
		updatedAt: new Date(1000),
	};
	expect(changedSince(seen, box)).toBeNull();
	expect(changedSince(seen, null)).toBe("the saved box is gone");
	expect(changedSince(seen, { ...box, status: "running" })).toBe(
		"the saved box is running",
	);
	expect(changedSince(seen, { ...box, currentSnapshotId: "snap_b" })).toBe(
		"the saved box has a new snapshot",
	);
	expect(changedSince(seen, { ...box, updatedAt: new Date(2000) })).toBe(
		"the saved box was updated",
	);
});

test("a revert refuses a saved box whose snapshot is gone, since the row would name a box that cannot wake", () => {
	expect(savedBoxProblem(BOX)).toBeNull();
	expect(savedBoxProblem({ ...BOX, snapshotExpired: "deleted" })).toContain(
		"cannot wake",
	);
});

test("a box stopped two hours ago is asleep two hours, though a settings write moved its updatedAt a minute ago", () => {
	const now = Date.UTC(2026, 11, 10, 6);
	const box = { updatedAt: new Date(now - 60_000) };
	const slept = asleepMs(box, new Date(now - 7_200_000), now);
	expect(slept).toBe(7_200_000);
	expect(
		decideWorkspaceAction({ ...MOVABLE, box: { ...BOX, asleepMs: slept } })
			.kind,
	).toBe("MOVE");
});

test("--min-asleep lets a box asleep 15 min move, which the default hour skips, and refuses a value without a unit", () => {
	const napping = { ...MOVABLE, box: { ...BOX, asleepMs: 900_000 } };
	expect(decideWorkspaceAction(napping)).toEqual({
		kind: "SKIP",
		reason: "asleep for less than an hour",
	});
	expect(
		decideWorkspaceAction({ ...napping, minAsleepMs: parseMinAsleep("10m") })
			.kind,
	).toBe("MOVE");
	expect(
		decideWorkspaceAction({ ...napping, minAsleepMs: parseMinAsleep("20m") }),
	).toEqual({ kind: "SKIP", reason: "asleep for less than 20 min" });
	expect(() => parseMinAsleep("10")).toThrow("minutes or hours");
	expect(() => parseMinAsleep("0m")).toThrow("minutes or hours");
	expect(parseDuration("--move-limit", "3h")).toBe(3 * 3_600_000);
});

test("a failed agents drive lookup refuses with its error, not as a missing drive", () => {
	expect(
		decideWorkspaceAction({
			...MOVABLE,
			regionDrives: { lookupFailed: "The operation timed out." },
		}),
	).toEqual({
		kind: "REFUSE",
		reason: "agents drive lookup for iad1 failed: The operation timed out.",
	});
});
