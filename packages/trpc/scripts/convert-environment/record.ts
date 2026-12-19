import { db, dbWs } from "@superset/db/client";
import {
	DRIVE_VERSION,
	environmentBuilds,
	environmentRepositories,
	environments,
	FIRST_VERSION,
	githubRepositories,
} from "@superset/db/schema";
import {
	and,
	desc,
	eq,
	isNotNull,
	isNull,
	like,
	sql,
	TransactionRollbackError,
} from "drizzle-orm";
import {
	currentGolden,
	IMAGE_VERSION_MARK,
	recordTemplateSave,
} from "../../src/lib/sandbox/environment-build";
import { STALE_BUILD_MS } from "../../src/lib/sandbox/environment-build/limits";

export type EnvironmentRow = typeof environments.$inferSelect;

/** Written on the promote row of a conversion; `--revert` restores only what it names. */
const MARK = "convert-environment";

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
	const [anyTemplate] = await db
		.select({ id: environmentBuilds.id })
		.from(environmentBuilds)
		.where(
			and(
				eq(environmentBuilds.environmentId, id),
				eq(environmentBuilds.status, "succeeded"),
				isNotNull(environmentBuilds.templateDrive),
				isNull(environmentBuilds.templateDeletedAt),
			),
		)
		.limit(1);
	const [running] = await db
		.select({ id: environmentBuilds.id })
		.from(environmentBuilds)
		.where(runningBuild(id))
		.limit(1);
	return {
		environment,
		liveTemplateOfGolden: Boolean(liveTemplate),
		anyLiveTemplate: Boolean(anyTemplate),
		buildRunning: Boolean(running),
		primaryRepository: primary ?? null,
	};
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
			.where(
				and(
					eq(environments.id, environment.id),
					eq(environments.sourceRef, environment.sourceRef),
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
		await tx
			.update(environmentBuilds)
			.set({
				workflowRunId: `${MARK} run=${args.runId} from=${environment.sourceRef}`,
			})
			.where(eq(environmentBuilds.id, args.buildId));
		return true;
	});
}

/**
 * An environment that forks nothing takes version 2 with no box: its next
 * workspace or build makes the drives. The promote row is the marker `--revert` reads.
 */
export async function recordImageVersion(args: {
	environment: EnvironmentRow;
	runId: string;
}): Promise<boolean> {
	const { environment } = args;
	return dbWs
		.transaction(async (tx) => {
			const [row] = await tx
				.update(environments)
				.set({ version: DRIVE_VERSION })
				.where(imageAt(environment, FIRST_VERSION))
				.returning({ id: environments.id });
			if (!row) return false;
			const [running] = await tx
				.select({ id: environmentBuilds.id })
				.from(environmentBuilds)
				.where(runningBuild(environment.id))
				.limit(1);
			if (running) {
				tx.rollback();
				return false;
			}
			const repositories = await tx
				.select({ id: environmentRepositories.repositoryId })
				.from(environmentRepositories)
				.where(eq(environmentRepositories.environmentId, environment.id));
			const now = new Date();
			await tx.insert(environmentBuilds).values({
				environmentId: environment.id,
				organizationId: environment.organizationId,
				status: "succeeded",
				trigger: "promote",
				kind: "fresh",
				repositoryIds: repositories.map((repository) => repository.id),
				primaryRepositoryId: environment.primaryRepositoryId,
				workflowRunId: `${IMAGE_VERSION_MARK} run=${args.runId}`,
				startedAt: now,
				finishedAt: now,
			});
			return true;
		})
		.catch((error) => {
			if (error instanceof TransactionRollbackError) return false;
			throw error;
		});
}

/** Back to version 1, only for an image environment this script moved and nothing changed since; its marker goes too. */
export async function revertImageVersion(
	environment: EnvironmentRow,
): Promise<"reverted" | "not ours" | "build running" | "changed"> {
	return dbWs.transaction(async (tx) => {
		const markers = await tx
			.select({ id: environmentBuilds.id })
			.from(environmentBuilds)
			.where(imageMarkers(environment.id));
		if (!markers.length) return "not ours";
		const [running] = await tx
			.select({ id: environmentBuilds.id })
			.from(environmentBuilds)
			.where(runningBuild(environment.id))
			.limit(1);
		if (running) return "build running";
		const [row] = await tx
			.update(environments)
			.set({ version: FIRST_VERSION })
			.where(imageAt(environment, DRIVE_VERSION))
			.returning({ id: environments.id });
		if (!row) return "changed";
		await tx.delete(environmentBuilds).where(imageMarkers(environment.id));
		return "reverted";
	});
}

function imageMarkers(environmentId: string) {
	return and(
		eq(environmentBuilds.environmentId, environmentId),
		eq(environmentBuilds.trigger, "promote"),
		like(environmentBuilds.workflowRunId, `${IMAGE_VERSION_MARK} %`),
	);
}

function runningBuild(environmentId: string) {
	return and(
		eq(environmentBuilds.environmentId, environmentId),
		eq(environmentBuilds.status, "running"),
		sql`${environmentBuilds.startedAt} > now() - make_interval(secs => ${STALE_BUILD_MS / 1000})`,
	);
}

function imageAt(environment: EnvironmentRow, version: number) {
	return and(
		eq(environments.id, environment.id),
		eq(environments.sourceKind, "image"),
		eq(environments.sourceRef, environment.sourceRef),
		eq(environments.version, version),
		isNull(environments.archivedAt),
	);
}

/** Null when this script did not make the environment's template drive. */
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
