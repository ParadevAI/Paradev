import { db } from "@superset/db/client";
import {
	cloudWorkspaces,
	environmentBuilds,
	environments,
	files,
} from "@superset/db/schema";
import { fileOriginalKey } from "@superset/shared/usercontent";
import { and, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { createConcurrencyLimit } from "../../router/cloud-workspace/concurrency-limit";
import { settleOrganizationNow } from "../../router/cloud-workspace/meter";
import { transitionCloudWorkspace } from "../../router/cloud-workspace/transition";
import { deleteObjects } from "../r2";
import { deleteSandbox } from "../sandbox";
import { isProductionDeployment } from "../sandbox/environment-build/deployment";
import {
	buildBoxName,
	freshBuildBoxName,
} from "../sandbox/environment-build/environment-build";

const CONCURRENCY = 10;
const FILE_BATCH = 500;

export type TeardownOutcome = "done" | "incomplete";

export interface TeardownWorkspace {
	id: string;
	provider: string;
	providerSandboxId: string;
}

export interface TeardownEnvironment {
	id: string;
	boxes: string[];
}

export interface TeardownDeps {
	settle: (organizationId: string) => Promise<void>;
	workspaces: (organizationId: string) => Promise<TeardownWorkspace[]>;
	archiveWorkspace: (id: string) => Promise<void>;
	deleteWorkspaceRow: (id: string) => Promise<void>;
	environments: (organizationId: string) => Promise<TeardownEnvironment[]>;
	deleteEnvironmentRow: (id: string) => Promise<void>;
	fileBatch: (organizationId: string, limit: number) => Promise<string[]>;
	deleteFileRows: (ids: string[]) => Promise<void>;
	deleteSandbox: (name: string) => Promise<unknown>;
	deleteObjects: (keys: string[]) => Promise<void>;
	providerCallsAllowed: () => boolean;
	now: () => number;
}

/** An environment's fork golden, kept build goldens and running build boxes; an image source is shared and never listed. */
export function environmentBoxes(
	environment: { sourceKind: string; sourceRef: string },
	builds: Array<{ id: string; status: string; goldenRef: string | null }>,
): string[] {
	const names = new Set<string>();
	if (environment.sourceKind === "fork") names.add(environment.sourceRef);
	for (const build of builds) {
		if (build.goldenRef) names.add(build.goldenRef);
		if (build.status === "running") {
			names.add(buildBoxName(build.id));
			names.add(freshBuildBoxName(build.id));
		}
	}
	return [...names];
}

const defaultDeps: TeardownDeps = {
	settle: settleOrganizationNow,
	workspaces: (organizationId) =>
		db
			.select({
				id: cloudWorkspaces.id,
				provider: cloudWorkspaces.provider,
				providerSandboxId: cloudWorkspaces.providerSandboxId,
			})
			.from(cloudWorkspaces)
			.where(eq(cloudWorkspaces.organizationId, organizationId)),
	archiveWorkspace: async (id) => {
		await transitionCloudWorkspace({
			id,
			from: ["provisioning", "awake", "asleep", "failed"],
			to: "archived",
			set: { sandboxUrl: null, deletedAt: new Date() },
		});
	},
	deleteWorkspaceRow: async (id) => {
		await db.delete(cloudWorkspaces).where(eq(cloudWorkspaces.id, id));
	},
	environments: async (organizationId) => {
		const rows = await db
			.select({
				id: environments.id,
				sourceKind: environments.sourceKind,
				sourceRef: environments.sourceRef,
			})
			.from(environments)
			.where(eq(environments.organizationId, organizationId));
		if (rows.length === 0) return [];
		const builds = await db
			.select({
				id: environmentBuilds.id,
				environmentId: environmentBuilds.environmentId,
				status: environmentBuilds.status,
				goldenRef: environmentBuilds.goldenRef,
			})
			.from(environmentBuilds)
			.where(
				and(
					inArray(
						environmentBuilds.environmentId,
						rows.map((row) => row.id),
					),
					or(
						eq(environmentBuilds.status, "running"),
						and(
							isNotNull(environmentBuilds.goldenRef),
							isNull(environmentBuilds.goldenDeletedAt),
						),
					),
				),
			);
		return rows.map((row) => ({
			id: row.id,
			boxes: environmentBoxes(
				row,
				builds.filter((build) => build.environmentId === row.id),
			),
		}));
	},
	// Its builds and secrets cascade with it.
	deleteEnvironmentRow: async (id) => {
		await db.delete(environments).where(eq(environments.id, id));
	},
	fileBatch: async (organizationId, limit) =>
		(
			await db
				.select({ id: files.id })
				.from(files)
				.where(eq(files.organizationId, organizationId))
				.limit(limit)
		).map((row) => row.id),
	deleteFileRows: async (ids) => {
		await db.delete(files).where(inArray(files.id, ids));
	},
	deleteSandbox,
	deleteObjects: (keys) => deleteObjects(keys),
	providerCallsAllowed: isProductionDeployment,
	now: Date.now,
};

async function forEachBounded<T>(
	items: readonly T[],
	expired: () => boolean,
	run: (item: T) => Promise<undefined | "skipped">,
): Promise<{ skipped: boolean; failures: unknown[] }> {
	const limit = createConcurrencyLimit(CONCURRENCY);
	let skipped = false;
	const results = await Promise.allSettled(
		items.map((item) =>
			limit(async () => {
				if (expired()) {
					skipped = true;
					return;
				}
				if ((await run(item)) === "skipped") skipped = true;
			}),
		),
	);
	return {
		skipped,
		failures: results.flatMap((result) =>
			result.status === "rejected" ? [result.reason] : [],
		),
	};
}

function throwFailures(organizationId: string, failures: unknown[]): void {
	if (failures.length === 0) return;
	throw new AggregateError(
		failures,
		`${failures.length} cloud deletes of ${organizationId} failed`,
	);
}

/**
 * Deletes everything an organization keeps outside the database: its
 * workspace boxes with their snapshots, its environments' goldens and build
 * boxes, and its file objects. Usage is settled first, since a deleted box
 * can no longer be metered. Each row goes after its provider data, so a
 * re-run picks up what is left; a box or object already gone counts as
 * done. Returns `incomplete` when `deadline` passed first, and throws when
 * a delete failed. Only `done` lets the organization row go.
 *
 * Outside production it makes no provider or billing call and deletes rows
 * only: a preview's or a local stack's database can hold production's rows,
 * and their sandbox credentials can reach production's project.
 */
export async function teardownOrganizationCloud(
	organizationId: string,
	{
		deadline = Number.POSITIVE_INFINITY,
		deps: overrides,
	}: { deadline?: number; deps?: Partial<TeardownDeps> } = {},
): Promise<TeardownOutcome> {
	const deps = { ...defaultDeps, ...overrides };
	const expired = () => deps.now() > deadline;
	const provider = deps.providerCallsAllowed();

	const pass = async (): Promise<TeardownOutcome> => {
		if (provider) await deps.settle(organizationId);

		// Repeats until a fresh read finds none, so a workspace made meanwhile is
		// caught, settled first like the rest.
		for (let round = 0; ; round += 1) {
			const rows = await deps.workspaces(organizationId);
			if (rows.length === 0) break;
			if (provider && round > 0) await deps.settle(organizationId);
			const workspaces = await forEachBounded(
				rows,
				expired,
				async (workspace) => {
					// A provision still in flight deletes the box it makes once the row is not live.
					await deps.archiveWorkspace(workspace.id);
					if (provider && workspace.provider === "vercel") {
						await deps.deleteSandbox(workspace.providerSandboxId);
					}
					await deps.deleteWorkspaceRow(workspace.id);
				},
			);
			throwFailures(organizationId, workspaces.failures);
			if (workspaces.skipped) return "incomplete";
		}

		const environmentRows = await forEachBounded(
			await deps.environments(organizationId),
			expired,
			async (environment) => {
				if (provider) {
					for (const box of environment.boxes) {
						if (expired()) return "skipped";
						await deps.deleteSandbox(box);
					}
				}
				await deps.deleteEnvironmentRow(environment.id);
			},
		);
		throwFailures(organizationId, environmentRows.failures);
		if (environmentRows.skipped) return "incomplete";

		while (!expired()) {
			const ids = await deps.fileBatch(organizationId, FILE_BATCH);
			if (ids.length === 0) return "done";
			if (provider) await deps.deleteObjects(ids.map(fileOriginalKey));
			await deps.deleteFileRows(ids);
		}
		return "incomplete";
	};

	for (;;) {
		const outcome = await pass();
		if (outcome !== "done") return outcome;
		// A workspace or environment made while the pass ran gets its own pass.
		const [workspaces, environmentRows] = await Promise.all([
			deps.workspaces(organizationId),
			deps.environments(organizationId),
		]);
		if (workspaces.length === 0 && environmentRows.length === 0) return "done";
	}
}
