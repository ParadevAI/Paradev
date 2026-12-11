import { db, dbWs } from "@superset/db/client";
import {
	environmentBuilds,
	environmentRepositories,
	environments,
	type SelectEnvironmentBuild,
} from "@superset/db/schema";
import { and, desc, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";

type EnvironmentRow = typeof environments.$inferSelect;

/** The workflow run id prefix of the row that marks a never-built environment the converter moved to version 2; kept out of history. */
export const IMAGE_VERSION_MARK = "convert-environment image-version";

/** Every build row a person sees: all but the converter's image version markers. */
export const shownInHistory = or(
	isNull(environmentBuilds.workflowRunId),
	sql`${environmentBuilds.workflowRunId} not like ${`${IMAGE_VERSION_MARK} %`}`,
);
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
				or(
					eq(environmentBuilds.goldenRef, replaced.sourceRef),
					eq(environmentBuilds.templateDrive, replaced.sourceRef),
				),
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

/**
 * The rows of saving a template drive as the environment's: the golden it
 * replaces stays restorable, and the save is a succeeded promote build.
 */
export async function recordTemplateSave(
	tx: Transaction,
	args: {
		buildId: string;
		environmentId: string;
		organizationId: string;
		replaced: CurrentGolden | null;
		repositoryIds: string[];
		primaryRepositoryId: string | null;
		goldenRef: string | null;
		templateDrive: string | null;
	},
): Promise<void> {
	const savedAt = new Date();
	await recordReplacedGolden(tx, {
		environmentId: args.environmentId,
		organizationId: args.organizationId,
		replaced: args.replaced,
		replacedAt: new Date(savedAt.getTime() - 1),
	});
	await tx.insert(environmentBuilds).values({
		id: args.buildId,
		environmentId: args.environmentId,
		organizationId: args.organizationId,
		status: "succeeded",
		trigger: "promote",
		kind: "incremental",
		repositoryIds: args.repositoryIds,
		primaryRepositoryId: args.primaryRepositoryId,
		goldenRef: args.goldenRef,
		templateDrive: args.templateDrive,
		startedAt: savedAt,
		finishedAt: savedAt,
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

/** Written before the box is created, so a build whose create fails still names it. */
export async function recordBuildSandbox(
	buildId: string,
	providerSandboxId: string,
): Promise<void> {
	await db
		.update(environmentBuilds)
		.set({ providerSandboxId })
		.where(eq(environmentBuilds.id, buildId));
}

export async function recordBuildSession(
	buildId: string,
	sessionId: string,
): Promise<void> {
	await db
		.update(environmentBuilds)
		.set({
			providerSessionIds: sql`array_append(${environmentBuilds.providerSessionIds}, ${sessionId})`,
		})
		.where(
			and(
				eq(environmentBuilds.id, buildId),
				sql`not (${sessionId} = any(${environmentBuilds.providerSessionIds}))`,
			),
		);
}

export async function recordBuildWorkflowRun(
	buildId: string,
	workflowRunId: string,
): Promise<void> {
	await db
		.update(environmentBuilds)
		.set({ workflowRunId })
		.where(eq(environmentBuilds.id, buildId));
}

export async function failBuild(
	buildId: string,
	error: string,
): Promise<boolean> {
	const rows = await db
		.update(environmentBuilds)
		.set({ status: "failed", error, finishedAt: new Date() })
		.where(
			and(
				eq(environmentBuilds.id, buildId),
				eq(environmentBuilds.status, "running"),
			),
		)
		.returning({ id: environmentBuilds.id });
	return rows.length > 0;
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
	templateDrive: string | null;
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
				templateDrive: args.templateDrive,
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
	version?: number;
}): Promise<boolean> {
	return dbWs.transaction(async (tx) => {
		const replaced = await currentGolden(tx, args.build.environmentId);
		const [row] = await tx
			.update(environments)
			.set({
				sourceKind: "fork",
				sourceRef: args.goldenRef,
				primaryRepositoryId: args.build.primaryRepositoryId,
				...(args.version === undefined ? {} : { version: args.version }),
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

/** Finished builds, newest first; the converter's markers are not builds. */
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
				shownInHistory,
			),
		)
		.orderBy(desc(environmentBuilds.startedAt))
		.limit(limit);
}

/**
 * Goldens of succeeded builds not deleted yet, newest first. A build saved
 * from a drive has only a template drive, which is then its `goldenRef`.
 */
export async function undeletedGoldens(environmentId: string): Promise<
	Array<{
		id: string;
		goldenRef: string;
		templateDrive: string | null;
		templateOnly: boolean;
	}>
> {
	const rows = await db
		.select({
			id: environmentBuilds.id,
			goldenRef: environmentBuilds.goldenRef,
			templateDrive: environmentBuilds.templateDrive,
		})
		.from(environmentBuilds)
		.where(
			and(
				eq(environmentBuilds.environmentId, environmentId),
				eq(environmentBuilds.status, "succeeded"),
				or(
					and(
						isNotNull(environmentBuilds.goldenRef),
						isNull(environmentBuilds.goldenDeletedAt),
					),
					and(
						isNull(environmentBuilds.goldenRef),
						isNull(environmentBuilds.templateDeletedAt),
					),
				),
			),
		)
		.orderBy(desc(environmentBuilds.startedAt));
	return rows.flatMap(({ goldenRef, ...row }) => {
		const ref = goldenRef ?? row.templateDrive;
		return ref ? [{ ...row, goldenRef: ref, templateOnly: !goldenRef }] : [];
	});
}

// The internal release's golden has no build row; it keeps the newest sealed template.
export async function newWorkspaceTemplate(
	environmentId: string,
): Promise<string | null> {
	const sourceRef = sql`(${db
		.select({ sourceRef: environments.sourceRef })
		.from(environments)
		.where(eq(environments.id, environmentId))})`;
	const own = or(
		eq(environmentBuilds.goldenRef, sourceRef),
		eq(environmentBuilds.templateDrive, sourceRef),
	);
	const [row] = await db
		.select({
			templateDrive: environmentBuilds.templateDrive,
			templateDeletedAt: environmentBuilds.templateDeletedAt,
		})
		.from(environmentBuilds)
		.where(
			and(
				eq(environmentBuilds.environmentId, environmentId),
				eq(environmentBuilds.status, "succeeded"),
				or(
					own,
					and(
						isNotNull(environmentBuilds.templateDrive),
						isNull(environmentBuilds.templateDeletedAt),
					),
				),
			),
		)
		.orderBy(sql`(${own}) desc nulls last`, desc(environmentBuilds.startedAt))
		.limit(1);
	return row && !row.templateDeletedAt ? row.templateDrive : null;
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

export async function markTemplateDeleted(buildId: string): Promise<void> {
	await db
		.update(environmentBuilds)
		.set({ templateDeletedAt: new Date() })
		.where(eq(environmentBuilds.id, buildId));
}
