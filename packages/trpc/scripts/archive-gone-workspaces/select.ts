export interface GoneCandidate {
	status: string;
	version: number;
	deletedAt: Date | null;
	box: { status: string; snapshotId: string | undefined } | null;
	/** Vercel's answer for the box's snapshot: null when it is not there, undefined when not read. */
	snapshot: { status: string; expiresAt: Date | undefined } | null | undefined;
}

export type GoneVerdict =
	| { archive: true; reason: "snapshot deleted" | "snapshot expired" }
	| { archive: false; reason: string };

/** Archive only a live, asleep or failed v1 row whose stopped box's snapshot Vercel reports gone. */
export function goneVerdict(row: GoneCandidate, now: number): GoneVerdict {
	const skip = (reason: string): GoneVerdict => ({ archive: false, reason });
	if (row.deletedAt !== null || row.version !== 1)
		return skip("not a live v1 row");
	if (row.status !== "asleep" && row.status !== "failed")
		return skip(row.status);
	if (!row.box) return skip("box not found");
	if (row.box.status !== "stopped") return skip(`box ${row.box.status}`);
	if (!row.box.snapshotId) return skip("box has no snapshot");
	if (row.snapshot === undefined) return skip("snapshot not read");
	if (row.snapshot === null || row.snapshot.status === "deleted")
		return { archive: true, reason: "snapshot deleted" };
	const { status, expiresAt } = row.snapshot;
	if (status !== "created" || (expiresAt && expiresAt.getTime() <= now)) {
		return { archive: true, reason: "snapshot expired" };
	}
	return skip("snapshot live");
}
