import { db, dbWs } from "@superset/db/client";
import {
	cloudWorkspaces,
	environmentBuilds,
	environmentRepositories,
	environments,
	type SelectEnvironmentBuild,
} from "@superset/db/schema";
import { and, desc, eq, isNotNull, isNull, ne } from "drizzle-orm";

type EnvironmentRow = typeof environments.$inferSelect;
type Transaction = Parameters<Parameters<typeof dbWs.transaction>[0]>[0];

export interface CurrentGolden {
	sourceKind: EnvironmentRow["sourceKind"];
	sourceRef: string;
	primaryRepositoryId: string | null;
	repositoryIds: string[];
}

/** What the environment forks now, with its repositories. Read it before a swap replaces it. */
export async function currentGolden(
	tx: Transaction,
	environmentId: string,
): Promise<CurrentGolden | null> {
	const [row] = await tx
		.select({
			sourceKind: environments.sourceKind,
			sourceRef: environments.sourceRef,
			primaryRepositoryId: environments.primaryRepositoryId,
		})
		.from(environments)
		.where(eq(environments.id, environmentId));
	if (!row) return null;
	const repositories = await tx
		.select({ repositoryId: environmentRepositories.repositoryId })
		.from(environmentRepositories)
		.where(eq(environmentRepositories.environmentId, environmentId));
	return {
		...row,
		repositoryIds: repositories.map((entry) => entry.repositoryId),
	};
}

/**
 * Records a replaced golden that no build made (one saved from a workspace
 * before history existed), so history can restore it and retention can
 * delete it.
 */
export async function recordReplacedGolden(
	tx: Transaction,
	args: {
		environmentId: string;
		organizationId: string;
		replaced: CurrentGolden | null;
		replacedAt: Date;
	},
): Promise<void> {
	const { replaced } = args;
	if (replaced?.sourceKind !== "fork") return;
	const [recorded] = await tx
		.select({ id: environmentBuilds.id })
		.from(environmentBuilds)
		.where(
			and(
				eq(environmentBuilds.environmentId, args.environmentId),
				eq(environmentBuilds.goldenRef, replaced.sourceRef),
			),
		)
		.limit(1);
	if (recorded) return;
	await tx.insert(environmentBuilds).values({
		environmentId: args.environmentId,
		organizationId: args.organizationId,
		status: "succeeded",
		trigger: "promote",
		kind: "incremental",
		repositoryIds: replaced.repositoryIds,
		primaryRepositoryId: replaced.primaryRepositoryId,
		goldenRef: replaced.sourceRef,
		startedAt: args.replacedAt,
		finishedAt: args.replacedAt,
	});
}

export async function loadBuild(buildId: string): Promise<{
	build: SelectEnvironmentBuild;
	environment: EnvironmentRow;
} | null> {
	const [row] = await db
		.select({ build: environmentBuilds, environment: environments })
		.from(environmentBuilds)
		.innerJoin(
			environments,
			eq(environmentBuilds.environmentId, environments.id),
		)
		.where(eq(environmentBuilds.id, buildId));
	return row ?? null;
}

export async function recordBuildCommit(
	buildId: string,
	commitSha: string,
): Promise<void> {
	await db
		.update(environmentBuilds)
		.set({ commitSha })
		.where(eq(environmentBuilds.id, buildId));
}

/** The release's running build of an environment image; the one-running-build index refuses a second. */
export async function startImageBuild(args: {
	environmentId: string;
	organizationId: string;
	repositoryId: string;
	commitSha: string;
}): Promise<string> {
	const [row] = await db
		.insert(environmentBuilds)
		.values({
			environmentId: args.environmentId,
			organizationId: args.organizationId,
			trigger: "release",
			kind: "fresh",
			repositoryIds: [args.repositoryId],
			primaryRepositoryId: args.repositoryId,
			commitSha: args.commitSha,
		})
		.returning({ id: environmentBuilds.id });
	if (!row) throw new Error("Could not record the build");
	return row.id;
}

export async function succeedImageBuild(
	buildId: string,
	golden: {
		goldenRef: string;
		imageDigest: string;
		goldenSnapshotId: string;
		bundleSha: string;
	},
): Promise<void> {
	await db
		.update(environmentBuilds)
		.set({ ...golden, status: "succeeded", finishedAt: new Date() })
		.where(eq(environmentBuilds.id, buildId));
}

/** A golden made from an environment image: what an overlay workspace starts from. */
export interface OverlayGolden {
	buildId: string;
	goldenRef: string;
	snapshotId: string;
	bundleSha: string;
	imageDigest: string;
	region: string;
}

/** The newest succeeded build of the environment with a golden snapshot. */
export async function currentOverlayGolden(
	environmentId: string,
): Promise<OverlayGolden | null> {
	const [row] = await db
		.select({
			buildId: environmentBuilds.id,
			goldenRef: environmentBuilds.goldenRef,
			snapshotId: environmentBuilds.goldenSnapshotId,
			bundleSha: environmentBuilds.bundleSha,
			imageDigest: environmentBuilds.imageDigest,
			region: environments.region,
		})
		.from(environmentBuilds)
		.innerJoin(
			environments,
			eq(environments.id, environmentBuilds.environmentId),
		)
		.where(
			and(
				eq(environmentBuilds.environmentId, environmentId),
				eq(environmentBuilds.status, "succeeded"),
				isNotNull(environmentBuilds.goldenSnapshotId),
				isNotNull(environmentBuilds.goldenRef),
				isNotNull(environmentBuilds.bundleSha),
				isNotNull(environmentBuilds.imageDigest),
				isNull(environmentBuilds.goldenDeletedAt),
			),
		)
		.orderBy(desc(environmentBuilds.startedAt))
		.limit(1);
	return (row as OverlayGolden | undefined) ?? null;
}

export async function failBuild(buildId: string, error: string): Promise<void> {
	await db
		.update(environmentBuilds)
		.set({ status: "failed", error, finishedAt: new Date() })
		.where(
			and(
				eq(environmentBuilds.id, buildId),
				eq(environmentBuilds.status, "running"),
			),
		);
}

/**
 * Makes `goldenRef` the golden new workspaces fork, with the repositories it
 * was built with. Guarded on the golden the build started from, so a promote
 * or archive during the build wins and this returns false. A replaced golden
 * no build made (one saved from a workspace) gets a `promote` row, so
 * retention can delete it later.
 */
export async function succeedBuild(args: {
	build: SelectEnvironmentBuild;
	previousSourceRef: string;
	goldenRef: string;
}): Promise<boolean> {
	return dbWs.transaction(async (tx) => {
		const replaced = await currentGolden(tx, args.build.environmentId);
		const [row] = await tx
			.update(environments)
			.set({
				sourceKind: "fork",
				sourceRef: args.goldenRef,
				primaryRepositoryId: args.build.primaryRepositoryId,
			})
			.where(
				and(
					eq(environments.id, args.build.environmentId),
					eq(environments.sourceRef, args.previousSourceRef),
					isNull(environments.archivedAt),
				),
			)
			.returning({ id: environments.id });
		if (!row) return false;
		await recordReplacedGolden(tx, {
			environmentId: args.build.environmentId,
			organizationId: args.build.organizationId,
			replaced,
			replacedAt: new Date(args.build.startedAt.getTime() - 1),
		});
		await tx
			.delete(environmentRepositories)
			.where(
				eq(environmentRepositories.environmentId, args.build.environmentId),
			);
		await tx.insert(environmentRepositories).values(
			args.build.repositoryIds.map((repositoryId) => ({
				environmentId: args.build.environmentId,
				repositoryId,
			})),
		);
		await tx
			.update(environmentBuilds)
			.set({
				status: "succeeded",
				goldenRef: args.goldenRef,
				finishedAt: new Date(),
			})
			.where(eq(environmentBuilds.id, args.build.id));
		return true;
	});
}

/**
 * Makes a kept build's golden the environment's again, with the repositories
 * it was built for. False when the environment changed since it was read.
 */
export async function restoreGolden(args: {
	build: SelectEnvironmentBuild;
	goldenRef: string;
	previousSourceRef: string;
}): Promise<boolean> {
	return dbWs.transaction(async (tx) => {
		const replaced = await currentGolden(tx, args.build.environmentId);
		const [row] = await tx
			.update(environments)
			.set({
				sourceKind: "fork",
				sourceRef: args.goldenRef,
				primaryRepositoryId: args.build.primaryRepositoryId,
			})
			.where(
				and(
					eq(environments.id, args.build.environmentId),
					eq(environments.sourceRef, args.previousSourceRef),
					isNull(environments.archivedAt),
				),
			)
			.returning({ id: environments.id });
		if (!row) return false;
		await recordReplacedGolden(tx, {
			environmentId: args.build.environmentId,
			organizationId: args.build.organizationId,
			replaced,
			replacedAt: new Date(),
		});
		await tx
			.delete(environmentRepositories)
			.where(
				eq(environmentRepositories.environmentId, args.build.environmentId),
			);
		await tx.insert(environmentRepositories).values(
			args.build.repositoryIds.map((repositoryId) => ({
				environmentId: args.build.environmentId,
				repositoryId,
			})),
		);
		return true;
	});
}

/** Finished builds, newest first. */
export async function finishedBuilds(
	environmentId: string,
	limit: number,
): Promise<SelectEnvironmentBuild[]> {
	return db
		.select()
		.from(environmentBuilds)
		.where(
			and(
				eq(environmentBuilds.environmentId, environmentId),
				ne(environmentBuilds.status, "running"),
			),
		)
		.orderBy(desc(environmentBuilds.startedAt))
		.limit(limit);
}

/** Goldens of succeeded builds not deleted yet, newest first. */
/** Goldens made from an environment image are a pool of their own: never restored, kept apart. */
export async function undeletedGoldens(
	environmentId: string,
	fromImage = false,
): Promise<Array<{ id: string; goldenRef: string }>> {
	const rows = await db
		.select({
			id: environmentBuilds.id,
			goldenRef: environmentBuilds.goldenRef,
		})
		.from(environmentBuilds)
		.where(
			and(
				eq(environmentBuilds.environmentId, environmentId),
				eq(environmentBuilds.status, "succeeded"),
				isNotNull(environmentBuilds.goldenRef),
				isNull(environmentBuilds.goldenDeletedAt),
				fromImage
					? isNotNull(environmentBuilds.goldenSnapshotId)
					: isNull(environmentBuilds.goldenSnapshotId),
			),
		)
		.orderBy(desc(environmentBuilds.startedAt));
	return rows.flatMap((row) =>
		row.goldenRef ? [{ id: row.id, goldenRef: row.goldenRef }] : [],
	);
}

/** The bundle an overlay workspace's golden was built on; every boot runs it. */
export async function goldenBundleSha(goldenRef: string): Promise<string> {
	const [row] = await db
		.select({ bundleSha: environmentBuilds.bundleSha })
		.from(environmentBuilds)
		.where(
			and(
				eq(environmentBuilds.goldenRef, goldenRef),
				isNotNull(environmentBuilds.goldenSnapshotId),
			),
		)
		.limit(1);
	if (!row?.bundleSha) throw new Error(`Golden ${goldenRef} has no bundle`);
	return row.bundleSha;
}

/** Goldens a workspace starts from, until it is retired. */
export async function pinnedGoldenRefs(
	environmentId: string,
): Promise<Set<string>> {
	const rows = await db
		.selectDistinct({ goldenRef: cloudWorkspaces.goldenRef })
		.from(cloudWorkspaces)
		.where(
			and(
				eq(cloudWorkspaces.environmentId, environmentId),
				isNotNull(cloudWorkspaces.goldenRef),
			),
		);
	return new Set(rows.flatMap((row) => (row.goldenRef ? [row.goldenRef] : [])));
}

/** The bundles of image goldens not deleted yet: their workspaces mount those agents drives. */
export async function undeletedGoldenBundles(): Promise<string[]> {
	const rows = await db
		.selectDistinct({ bundleSha: environmentBuilds.bundleSha })
		.from(environmentBuilds)
		.where(
			and(
				isNotNull(environmentBuilds.goldenSnapshotId),
				isNull(environmentBuilds.goldenDeletedAt),
			),
		);
	return rows.flatMap((row) => (row.bundleSha ? [row.bundleSha] : []));
}

export async function markGoldenDeleted(buildId: string): Promise<void> {
	await db
		.update(environmentBuilds)
		.set({ goldenDeletedAt: new Date() })
		.where(eq(environmentBuilds.id, buildId));
}

export async function activeEnvironments(): Promise<
	Array<{ id: string; organizationId: string }>
> {
	return db
		.select({
			id: environments.id,
			organizationId: environments.organizationId,
		})
		.from(environments)
		.where(isNull(environments.archivedAt));
}

/** False when the build is no longer running. */
export async function markBuildFresh(buildId: string): Promise<boolean> {
	const rows = await db
		.update(environmentBuilds)
		.set({ kind: "fresh" })
		.where(
			and(
				eq(environmentBuilds.id, buildId),
				eq(environmentBuilds.status, "running"),
			),
		)
		.returning({ id: environmentBuilds.id });
	return rows.length > 0;
}
