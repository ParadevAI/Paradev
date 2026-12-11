/** Vercel may report a snapshot past expiresAt before it is gone: wait this long after it. */
export const EXPIRY_MARGIN_MS = 24 * 60 * 60 * 1000;

export interface GoneCandidate {
	status: string;
	version: number;
	deletedAt: Date | null;
	workspaceDrive: string | null;
	/** null when Vercel answers 404 for the saved box itself. */
	box: { status: string; snapshotId: string | undefined } | null;
	/** Vercel's answer for the box's snapshot: null when it is not there, undefined when not read. */
	snapshot: { status: string; expiresAt: Date | undefined } | null | undefined;
}

export type GoneVerdict =
	| {
			archive: true;
			reason: "box gone" | "snapshot deleted" | "snapshot expired";
	  }
	| { archive: false; reason: string };

/** Archive only a live, asleep or failed v1 row whose saved box, or its snapshot, Vercel reports gone. */
export function goneVerdict(row: GoneCandidate, now: number): GoneVerdict {
	const skip = (reason: string): GoneVerdict => ({ archive: false, reason });
	if (row.deletedAt !== null || row.version !== 1)
		return skip("not a live v1 row");
	if (row.workspaceDrive !== null) return skip("has a drive");
	if (row.status !== "asleep" && row.status !== "failed")
		return skip(row.status);
	if (!row.box) return { archive: true, reason: "box gone" };
	if (row.box.status !== "stopped") return skip(`box ${row.box.status}`);
	if (!row.box.snapshotId) return skip("box has no snapshot");
	if (row.snapshot === undefined) return skip("snapshot not read");
	if (row.snapshot === null || row.snapshot.status === "deleted")
		return { archive: true, reason: "snapshot deleted" };
	const { status, expiresAt } = row.snapshot;
	if (status !== "created") return skip(`snapshot ${status}`);
	if (!expiresAt || expiresAt.getTime() > now) return skip("snapshot live");
	if (expiresAt.getTime() + EXPIRY_MARGIN_MS > now)
		return skip("snapshot expired less than 24 h ago");
	return { archive: true, reason: "snapshot expired" };
}
