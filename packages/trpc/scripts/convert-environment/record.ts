import { db, dbWs } from "@superset/db/client";
import {
	DRIVE_VERSION,
	environmentBuilds,
	environmentRepositories,
	environments,
	FIRST_VERSION,
	githubRepositories,
} from "@superset/db/schema";
import { and, desc, eq, isNotNull, isNull, like, sql } from "drizzle-orm";
import {
	currentGolden,
	recordTemplateSave,
	restoreGolden,
} from "../../src/lib/sandbox/environment-build";

export type EnvironmentRow = typeof environments.$inferSelect;

/** Written on the promote row of a conversion; `--revert` restores only what it names. */
const MARK = "convert-environment";
const marker = (runId: string, golden: string) =>
	`${MARK} run=${runId} from=${golden}`;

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

const unchanged = (environment: EnvironmentRow) =>
	and(
		eq(environments.id, environment.id),
		eq(environments.sourceRef, environment.sourceRef),
		isNull(environments.archivedAt),
	);

/** False when the environment changed meanwhile. */
export async function setVersion(
	environment: EnvironmentRow,
	version: number,
): Promise<boolean> {
	const rows = await db
		.update(environments)
		.set({ version })
		.where(unchanged(environment))
		.returning({ id: environments.id });
	return rows.length > 0;
}

/** The same rows as saving a drive workspace as the environment, plus the marker; false when it changed meanwhile. */
export async function recordConversion(args: {
	environment: EnvironmentRow;
	buildId: string;
	runId: string;
	templateDrive: string;
}): Promise<boolean> {
	const { environment } = args;
	return dbWs.transaction(async (tx) => {
		const replaced = await currentGolden(tx, environment.id);
		const [row] = await tx
			.update(environments)
			.set({
				sourceRef: args.templateDrive,
				version: sql`greatest(${environments.version}, ${DRIVE_VERSION})`,
			})
			.where(unchanged(environment))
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
		await tx
			.update(environmentBuilds)
			.set({ workflowRunId: marker(args.runId, environment.sourceRef) })
			.where(eq(environmentBuilds.id, args.buildId));
		return true;
	});
}

/** The golden this script replaced with the environment's current template drive, and its kept build row; null when this script did not make the drive. */
export async function convertedFrom(environment: EnvironmentRow) {
	const [promote] = await db
		.select({ marker: environmentBuilds.workflowRunId })
		.from(environmentBuilds)
		.where(
			and(
				eq(environmentBuilds.environmentId, environment.id),
				eq(environmentBuilds.templateDrive, environment.sourceRef),
				eq(environmentBuilds.trigger, "promote"),
				like(environmentBuilds.workflowRunId, `${MARK} %`),
			),
		)
		.limit(1);
	const golden = /\bfrom=(\S+)$/.exec(promote?.marker ?? "")?.[1];
	if (!golden) return null;
	const build = await db.query.environmentBuilds.findFirst({
		where: and(
			eq(environmentBuilds.environmentId, environment.id),
			eq(environmentBuilds.status, "succeeded"),
			eq(environmentBuilds.goldenRef, golden),
			isNull(environmentBuilds.goldenDeletedAt),
		),
		orderBy: desc(environmentBuilds.startedAt),
	});
	return { golden, build: build ?? null };
}

export async function revertToGolden(
	environment: EnvironmentRow,
	build: NonNullable<
		NonNullable<Awaited<ReturnType<typeof convertedFrom>>>["build"]
	>,
	golden: string,
): Promise<boolean> {
	return restoreGolden({
		build,
		goldenRef: golden,
		previousSourceRef: environment.sourceRef,
		version: FIRST_VERSION,
	});
}
