import { readFileSync } from "node:fs";
import { db, dbWs } from "@superset/db/client";
import {
	DRIVE_VERSION,
	environmentBuilds,
	environmentRepositories,
	environments,
	FIRST_VERSION,
	githubRepositories,
} from "@superset/db/schema";
import { and, desc, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";
import {
	currentGolden,
	recordTemplateSave,
	restoreGolden,
} from "../../src/lib/sandbox/environment-build";

export type EnvironmentRow = typeof environments.$inferSelect;

export async function loadEnvironment(id: string) {
	const environment = await db.query.environments.findFirst({
		where: eq(environments.id, id),
	});
	if (!environment) throw new Error(`no environment ${id}`);
	const [liveTemplate] = await db
		.select({ id: environmentBuilds.id })
		.from(environmentBuilds)
		.where(
			and(
				eq(environmentBuilds.environmentId, id),
				eq(environmentBuilds.status, "succeeded"),
				eq(environmentBuilds.goldenRef, environment.sourceRef),
				isNotNull(environmentBuilds.templateDrive),
				isNull(environmentBuilds.templateDeletedAt),
			),
		)
		.limit(1);
	const [primary] = environment.primaryRepositoryId
		? await db
				.select({
					fullName: githubRepositories.fullName,
					defaultBranch: githubRepositories.defaultBranch,
				})
				.from(githubRepositories)
				.where(eq(githubRepositories.id, environment.primaryRepositoryId))
		: [];
	return {
		environment,
		liveTemplateOfGolden: Boolean(liveTemplate),
		primaryRepository: primary ?? null,
	};
}

export async function environmentsOfOrganization(
	organizationId: string,
): Promise<string[]> {
	const rows = await db
		.select({ id: environments.id })
		.from(environments)
		.where(
			and(
				eq(environments.organizationId, organizationId),
				isNull(environments.archivedAt),
			),
		);
	return rows.map((row) => row.id);
}

/** False when the environment changed or is already at the drive version. */
export async function markDriveVersion(
	environment: EnvironmentRow,
): Promise<boolean> {
	const rows = await db
		.update(environments)
		.set({ version: DRIVE_VERSION })
		.where(
			and(
				eq(environments.id, environment.id),
				eq(environments.sourceRef, environment.sourceRef),
				lt(environments.version, DRIVE_VERSION),
				isNull(environments.archivedAt),
			),
		)
		.returning({ id: environments.id });
	return rows.length > 0;
}

/** The same rows as saving a drive workspace as the environment; false when it changed meanwhile. */
export async function recordConversion(args: {
	environment: EnvironmentRow;
	buildId: string;
	templateDrive: string;
}): Promise<boolean> {
	const { environment } = args;
	return dbWs.transaction(async (tx) => {
		const replaced = await currentGolden(tx, environment.id);
		const [row] = await tx
			.update(environments)
			.set({ sourceRef: args.templateDrive, version: DRIVE_VERSION })
			.where(
				and(
					eq(environments.id, environment.id),
					eq(environments.sourceRef, environment.sourceRef),
					lt(environments.version, DRIVE_VERSION),
					isNull(environments.archivedAt),
				),
			)
			.returning({ id: environments.id });
		if (!row) return false;
		const repositories = await tx
			.select({ id: environmentRepositories.repositoryId })
			.from(environmentRepositories)
			.where(eq(environmentRepositories.environmentId, environment.id));
		await recordTemplateSave(tx, {
			buildId: args.buildId,
			environmentId: environment.id,
			organizationId: environment.organizationId,
			replaced,
			repositoryIds: repositories.map((repository) => repository.id),
			primaryRepositoryId: environment.primaryRepositoryId,
			goldenRef: null,
			templateDrive: args.templateDrive,
		});
		return true;
	});
}

/** The newest kept golden of a succeeded build: what a revert restores. */
export async function keptGolden(environmentId: string) {
	return db.query.environmentBuilds.findFirst({
		where: and(
			eq(environmentBuilds.environmentId, environmentId),
			eq(environmentBuilds.status, "succeeded"),
			isNotNull(environmentBuilds.goldenRef),
			isNull(environmentBuilds.goldenDeletedAt),
		),
		orderBy: desc(environmentBuilds.startedAt),
	});
}

export async function revertToGolden(
	environment: EnvironmentRow,
	build: NonNullable<Awaited<ReturnType<typeof keptGolden>>>,
): Promise<boolean> {
	if (!build.goldenRef) return false;
	return restoreGolden({
		build,
		goldenRef: build.goldenRef,
		previousSourceRef: environment.sourceRef,
		version: FIRST_VERSION,
	});
}

/** A marked environment that was never built goes back without a golden. */
export async function unmarkNeverBuilt(
	environment: EnvironmentRow,
): Promise<boolean> {
	const rows = await db
		.update(environments)
		.set({ version: FIRST_VERSION })
		.where(
			and(
				eq(environments.id, environment.id),
				eq(environments.sourceKind, "image"),
				eq(environments.sourceRef, environment.sourceRef),
			),
		)
		.returning({ id: environments.id });
	return rows.length > 0;
}

const FILL = new URL(
	"../../../db/drizzle/0220_environment_version.sql",
	import.meta.url,
);

/** Runs the version fill of migration 0220 again; it changes only rows still below 2. */
export async function refillVersions(): Promise<number[]> {
	const updates = readFileSync(FILL, "utf8")
		.split("--> statement-breakpoint")
		.filter((statement) => statement.includes("UPDATE"));
	if (updates.length !== 2)
		throw new Error(`expected 2 fill UPDATEs, found ${updates.length}`);
	return dbWs.transaction(async (tx) => {
		const changed: number[] = [];
		for (const update of updates) {
			changed.push((await tx.execute(sql.raw(update))).rowCount ?? 0);
		}
		return changed;
	});
}
