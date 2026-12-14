import { db } from "@superset/db/client";
import {
	cloudWorkspaces,
	environmentBuilds,
	environments,
} from "@superset/db/schema";
import { type AnyColumn, and, eq, isNull, type SQL, sql } from "drizzle-orm";
import {
	deleteDrive,
	deleteSandbox,
	sandboxMovedAt,
	waitForDriveDetached,
} from "../../lib/sandbox";

/** A moved workspace's saved box stays this long, for a rollback. */
export const MOVED_BOX_KEEP_MS = 14 * 24 * 60 * 60 * 1000;

/** `column` is one of `names`, passed as one array parameter whatever its length. */
export function anyOf(column: AnyColumn, names: readonly string[]): SQL {
	return sql`${column} = any(${sql.param([...names])}::text[])`;
}

/**
 * The names among `names` that a workspace row, in any status, or an
 * unarchived environment names: its active golden, or an older golden its
 * builds keep. A retire clears the row's name in the write that commits to
 * it, so a name still on a row is that row's.
 */
export async function namedSandboxes(
	names: readonly string[],
): Promise<Set<string>> {
	if (names.length === 0) return new Set();
	const [workspaces, goldens, kept] = await Promise.all([
		db
			.select({ name: cloudWorkspaces.providerSandboxId })
			.from(cloudWorkspaces)
			.where(anyOf(cloudWorkspaces.providerSandboxId, names)),
		db
			.select({ name: environments.sourceRef })
			.from(environments)
			.where(
				and(
					anyOf(environments.sourceRef, names),
					isNull(environments.archivedAt),
				),
			),
		db
			.select({ name: environmentBuilds.goldenRef })
			.from(environmentBuilds)
			.innerJoin(
				environments,
				eq(environments.id, environmentBuilds.environmentId),
			)
			.where(
				and(
					anyOf(environmentBuilds.goldenRef, names),
					isNull(environmentBuilds.goldenDeletedAt),
					isNull(environments.archivedAt),
				),
			),
	]);
	return new Set(
		[...workspaces, ...goldens, ...kept].flatMap((row) =>
			row.name ? [row.name] : [],
		),
	);
}

export async function namedDrives(
	names: readonly string[],
): Promise<Set<string>> {
	if (names.length === 0) return new Set();
	const [workspaces, templates] = await Promise.all([
		db
			.select({ name: cloudWorkspaces.workspaceDrive })
			.from(cloudWorkspaces)
			.where(anyOf(cloudWorkspaces.workspaceDrive, names)),
		db
			.select({ name: environmentBuilds.templateDrive })
			.from(environmentBuilds)
			.innerJoin(
				environments,
				eq(environmentBuilds.environmentId, environments.id),
			)
			.where(
				and(
					anyOf(environmentBuilds.templateDrive, names),
					eq(environmentBuilds.status, "succeeded"),
					isNull(environmentBuilds.goldenDeletedAt),
					isNull(environmentBuilds.templateDeletedAt),
					isNull(environments.archivedAt),
				),
			),
	]);
	return new Set(
		[...workspaces, ...templates].flatMap((row) =>
			row.name ? [row.name] : [],
		),
	);
}

/**
 * Deletes a box, with its snapshots, then its drive, unless a row names the
 * box or it is a recent rollback box; false when it is kept, a delete is refused,
 * or the drive stays attached. The tag is read here, not trusted from the listing:
 * a move can tag the box after the listing.
 * No row names what a failed delete leaves, so the cleanup job deletes it once
 * it is 7 days old.
 */
export async function teardownBox(
	name: string,
	workspaceDrive?: string | null,
): Promise<boolean> {
	if ((await namedSandboxes([name])).has(name)) return false;
	const movedAt = await sandboxMovedAt(name);
	if (movedAt && Date.now() - movedAt < MOVED_BOX_KEEP_MS) return false;
	if (!(await deleteSandbox(name))) return false;
	if (!workspaceDrive) return true;
	return (
		(await waitForDriveDetached(workspaceDrive)) && deleteDrive(workspaceDrive)
	);
}
