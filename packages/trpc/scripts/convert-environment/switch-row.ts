import { db } from "@superset/db/client";
import {
	cloudWorkspaces,
	DRIVE_VERSION,
	FIRST_VERSION,
} from "@superset/db/schema";
import { and, eq, isNull, lte, or } from "drizzle-orm";

type Row = typeof cloudWorkspaces.$inferSelect;

const sameOrBothNull = <T>(
	column: Parameters<typeof isNull>[0],
	value: T | null,
) => (value === null ? isNull(column) : eq(column, value));

/**
 * Points the row at the drive only while it is still the saved-box row read at
 * the start, asleep or failed over a box that can still wake; a failed row
 * comes out asleep. A wake that resumes the saved box after this records
 * nothing: its write is conditional on the box the row names.
 */
export async function switchToDrive(
	row: Row,
	next: { box: string; drive: string },
): Promise<boolean> {
	const moved = await db
		.update(cloudWorkspaces)
		.set({
			providerSandboxId: next.box,
			workspaceDrive: next.drive,
			version: DRIVE_VERSION,
			status: "asleep",
			failureReason: null,
			failedAt: null,
		})
		.where(
			and(
				eq(cloudWorkspaces.id, row.id),
				eq(cloudWorkspaces.status, row.status),
				sameOrBothNull(cloudWorkspaces.failureReason, row.failureReason),
				eq(cloudWorkspaces.providerSandboxId, row.providerSandboxId),
				eq(cloudWorkspaces.version, FIRST_VERSION),
				isNull(cloudWorkspaces.workspaceDrive),
				sameOrBothNull(cloudWorkspaces.sandboxSessionId, row.sandboxSessionId),
			),
		)
		.returning({ id: cloudWorkspaces.id });
	return moved.length > 0;
}

/** Back onto the saved box, only while the row is still the asleep drive row given. */
export async function switchBack(row: Row, savedBox: string): Promise<boolean> {
	const back = await db
		.update(cloudWorkspaces)
		.set({
			providerSandboxId: savedBox,
			workspaceDrive: null,
			version: FIRST_VERSION,
			sandboxUrl: null,
			sandboxSessionId: null,
		})
		.where(
			and(
				eq(cloudWorkspaces.id, row.id),
				eq(cloudWorkspaces.status, "asleep"),
				eq(cloudWorkspaces.providerSandboxId, row.providerSandboxId),
				eq(cloudWorkspaces.version, DRIVE_VERSION),
				eq(cloudWorkspaces.workspaceDrive, row.workspaceDrive ?? ""),
				sameOrBothNull(cloudWorkspaces.sandboxSessionId, row.sandboxSessionId),
			),
		)
		.returning({ id: cloudWorkspaces.id });
	return back.length > 0;
}

/** Refuses every wake of a saved-box row until `until`; false when another hold is on or it moved. */
export async function holdWakes(id: string, until: Date): Promise<boolean> {
	const held = await db
		.update(cloudWorkspaces)
		.set({ wakeHeldUntil: until })
		.where(
			and(
				eq(cloudWorkspaces.id, id),
				eq(cloudWorkspaces.version, FIRST_VERSION),
				or(
					isNull(cloudWorkspaces.wakeHeldUntil),
					lte(cloudWorkspaces.wakeHeldUntil, new Date()),
				),
			),
		)
		.returning({ id: cloudWorkspaces.id });
	return held.length > 0;
}

/** Ends the hold `holdWakes` set, and no other. */
export async function releaseWakes(id: string, until: Date): Promise<void> {
	await db
		.update(cloudWorkspaces)
		.set({ wakeHeldUntil: null })
		.where(
			and(eq(cloudWorkspaces.id, id), eq(cloudWorkspaces.wakeHeldUntil, until)),
		);
}
