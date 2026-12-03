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
	sandboxDeletesAllowed,
	stopSandbox,
	waitForDriveDetached,
} from "../../lib/sandbox";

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

/** The drives among `names` that a workspace row, in any status, names. */
export async function namedDrives(
	names: readonly string[],
): Promise<Set<string>> {
	if (names.length === 0) return new Set();
	const rows = await db
		.select({ name: cloudWorkspaces.driveName })
		.from(cloudWorkspaces)
		.where(anyOf(cloudWorkspaces.driveName, names));
	return new Set(rows.flatMap((row) => (row.name ? [row.name] : [])));
}

/**
 * Deletes a box, with its snapshots, then its drive, unless a row names the
 * box; false when one does. A delete that fails is retried by the cleanup job's next run.
 */
export async function teardownBox(
	name: string,
	driveName?: string | null,
): Promise<boolean> {
	if (!sandboxDeletesAllowed(`box ${name}`)) return false;
	if ((await namedSandboxes([name])).has(name)) return false;
	await stopSandbox(name);
	await deleteSandbox(name);
	if (driveName) {
		await waitForDriveDetached(driveName, Date.now() + DRIVE_RELEASE_MS);
		await deleteDrive(driveName);
	}
	return true;
}

/** A deleted box lets go of its drive within seconds; a drive still held is a leftover for the next run. */
const DRIVE_RELEASE_MS = 20_000;
