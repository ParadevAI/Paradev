import type { RegionDrives } from "../../src/lib/sandbox/overlay-root";
import { regionDrivesRefusal } from "./action";

export interface WorkspaceActionInput {
	status: string;
	failureReason: string | null;
	version: number;
	region: string;
	regionDrives: RegionDrives;
	box: (SavedBox & { asleepMs: number }) | null;
	minAsleepMs?: number;
}

/** A flag's minutes or hours, such as 10m or 1h. */
export function parseDuration(flag: string, value: string): number {
	const match = /^([1-9]\d*)(m|h)$/.exec(value);
	if (!match)
		throw new Error(
			`${flag} ${value}: give minutes or hours, such as 10m or 1h`,
		);
	return Number(match[1]) * (match[2] === "h" ? 3_600_000 : 60_000);
}

/** `--min-asleep`; one hour when not given. */
export function parseMinAsleep(value = "1h"): number {
	return parseDuration("--min-asleep", value);
}

export interface SavedBox {
	status: string;
	persistent: boolean;
	snapshot: string | undefined;
	/** When its last snapshot expired or was deleted: nothing can resume the box. */
	snapshotExpired?: string;
}

/** Why a row cannot be pointed at this saved box, or null: a move and a revert both ask. */
export function savedBoxProblem(box: SavedBox | null): string | null {
	if (!box) return "the saved box is gone";
	if (!box.persistent) return "the box is not a saved box";
	if (box.status !== "stopped") return `the saved box is ${box.status}`;
	if (!box.snapshot)
		return "the saved box has no snapshot: the workspace cannot wake";
	if (box.snapshotExpired)
		return `the saved box's snapshot expired ${box.snapshotExpired}: the workspace cannot wake`;
	return null;
}

/** The first rule that holds decides; a workspace no rule stops is moved. */
export function decideWorkspaceAction(input: WorkspaceActionInput) {
	const { box, minAsleepMs = parseMinAsleep() } = input;
	const problem = savedBoxProblem(box);
	const noDrives = regionDrivesRefusal(input.region, input.regionDrives);
	const wakeableFailed =
		input.status === "failed" &&
		input.failureReason === "sandbox_gone" &&
		problem === null;
	const rules: [boolean, "SKIP" | "REFUSE", string][] = [
		[input.version >= 2, "SKIP", "already on a drive"],
		[
			input.status !== "asleep" && !wakeableFailed,
			"REFUSE",
			`${input.status}, not asleep`,
		],
		[noDrives !== null, "REFUSE", noDrives ?? ""],
		[problem !== null, "REFUSE", problem ?? ""],
		[
			(box?.asleepMs ?? 0) < minAsleepMs,
			"SKIP",
			`asleep for less than ${minAsleepMs === parseMinAsleep() ? "an hour" : `${minAsleepMs / 60_000} min`}`,
		],
	];
	const [, kind, reason] = rules.find(([holds]) => holds) ?? [
		true,
		"MOVE",
		wakeableFailed
			? "failed row over a wakeable saved box"
			: "asleep saved box",
	];
	return { kind, reason };
}

export interface SeenBox {
	snapshot: string | undefined;
	updatedAt: number;
}

/** Why the saved box is no longer the one seen before, or null: a wake may resume it at any time. */
export function changedSince(
	seen: SeenBox,
	box: { status: string; currentSnapshotId?: string; updatedAt: Date } | null,
): string | null {
	if (!box) return "the saved box is gone";
	if (box.status !== "stopped") return `the saved box is ${box.status}`;
	if (box.currentSnapshotId !== seen.snapshot)
		return "the saved box has a new snapshot";
	if (box.updatedAt.getTime() !== seen.updatedAt)
		return "the saved box was updated";
	return null;
}

/** Asleep since its last snapshot, made when it stopped: a settings or tag write also moves updatedAt. */
export const asleepMs = (
	box: { updatedAt: Date },
	snapshotAt: Date | undefined,
	now: number,
) => now - (snapshotAt ?? box.updatedAt).getTime();
