import { db } from "@superset/db/client";
import {
	cloudWorkspaces,
	environmentBuilds,
	environments,
	files,
} from "@superset/db/schema";
import { fileOriginalKey } from "@superset/shared/usercontent";
import { and, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { env } from "../../env";
import { createConcurrencyLimit } from "../../router/cloud-workspace/concurrency-limit";
import { settleOrganizationNow } from "../../router/cloud-workspace/meter";
import { transitionCloudWorkspace } from "../../router/cloud-workspace/transition";
import { deleteObjects } from "../r2";
import { deleteSandbox } from "../sandbox";
import {
	buildBoxName,
	freshBuildBoxName,
} from "../sandbox/environment-build/environment-build";
import { markGoldenDeleted } from "../sandbox/environment-build/store";

const CONCURRENCY = 10;
const FILE_BATCH = 500;

export type TeardownOutcome = "done" | "incomplete";

export interface TeardownWorkspace {
	id: string;
	provider: string;
	providerSandboxId: string;
}

/** A provider box an environment owns; `buildId` is set when deleting it retires that build's golden. */
export interface TeardownEnvironmentBox {
	name: string;
	buildId: string | null;
}

export interface TeardownDeps {
	settle: (organizationId: string) => Promise<void>;
	workspaces: (organizationId: string) => Promise<TeardownWorkspace[]>;
	archiveWorkspace: (id: string) => Promise<void>;
	deleteWorkspaceRow: (id: string) => Promise<void>;
	environmentBoxes: (
		organizationId: string,
	) => Promise<TeardownEnvironmentBox[]>;
	markGoldenDeleted: (buildId: string) => Promise<void>;
	fileBatch: (organizationId: string, limit: number) => Promise<string[]>;
	deleteFileRows: (ids: string[]) => Promise<void>;
	deleteSandbox: (name: string) => Promise<void>;
	deleteObjects: (keys: string[]) => Promise<void>;
	providerDeletesAllowed: () => boolean;
	now: () => number;
}

/** The boxes of fork goldens, kept build goldens and running builds; an image source is shared and never listed. */
export function environmentBoxes({
	goldens,
	builds,
}: {
	goldens: Array<{ sourceRef: string }>;
	builds: Array<{ id: string; status: string; goldenRef: string | null }>;
}): TeardownEnvironmentBox[] {
	// A build's entry replaces the golden's, so deleting it also retires the build.
	const byName = new Map<string, TeardownEnvironmentBox>();
	const add = (box: TeardownEnvironmentBox) => byName.set(box.name, box);
	for (const golden of goldens) add({ name: golden.sourceRef, buildId: null });
	for (const build of builds) {
		if (build.goldenRef) add({ name: build.goldenRef, buildId: build.id });
		if (build.status === "running") {
			add({ name: buildBoxName(build.id), buildId: null });
			add({ name: freshBuildBoxName(build.id), buildId: null });
		}
	}
	return [...byName.values()];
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
	environmentBoxes: async (organizationId) => {
		const goldens = await db
			.select({ sourceRef: environments.sourceRef })
			.from(environments)
			.where(
				and(
					eq(environments.organizationId, organizationId),
					eq(environments.sourceKind, "fork"),
				),
			);
		const builds = await db
			.select({
				id: environmentBuilds.id,
				status: environmentBuilds.status,
				goldenRef: environmentBuilds.goldenRef,
			})
			.from(environmentBuilds)
			.innerJoin(
				environments,
				eq(environments.id, environmentBuilds.environmentId),
			)
			.where(
				and(
					eq(environments.organizationId, organizationId),
					or(
						eq(environmentBuilds.status, "running"),
						and(
							isNotNull(environmentBuilds.goldenRef),
							isNull(environmentBuilds.goldenDeletedAt),
						),
					),
				),
			);
		return environmentBoxes({ goldens, builds });
	},
	markGoldenDeleted,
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
	// A preview's database branch names production's boxes and objects.
	providerDeletesAllowed: () => env.VERCEL_ENV !== "preview",
	now: Date.now,
};

async function forEachBounded<T>(
	items: readonly T[],
	expired: () => boolean,
	run: (item: T) => Promise<void>,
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
				await run(item);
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

/**
 * Deletes everything an organization keeps outside the database: its
 * workspace boxes with their snapshots, its environments' goldens and build
 * boxes, and its file objects. Usage is settled first, since a deleted box
 * can no longer be metered. Each row goes after its provider data, so a
 * re-run picks up what is left; a box or object already gone counts as
 * done. Returns `incomplete` when `deadline` passed first, and throws when
 * a delete failed. Only `done` lets the organization row go.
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
	const provider = deps.providerDeletesAllowed();
	await deps.settle(organizationId);

	const workspaces = await forEachBounded(
		await deps.workspaces(organizationId),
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

	const boxes = await forEachBounded(
		await deps.environmentBoxes(organizationId),
		expired,
		async (box) => {
			if (provider) await deps.deleteSandbox(box.name);
			if (box.buildId) await deps.markGoldenDeleted(box.buildId);
		},
	);

	const failures = [...workspaces.failures, ...boxes.failures];
	if (failures.length > 0) {
		throw new AggregateError(
			failures,
			`${failures.length} cloud deletes of ${organizationId} failed`,
		);
	}
	if (workspaces.skipped || boxes.skipped) return "incomplete";

	while (!expired()) {
		const ids = await deps.fileBatch(organizationId, FILE_BATCH);
		if (ids.length === 0) return "done";
		if (provider) await deps.deleteObjects(ids.map(fileOriginalKey));
		await deps.deleteFileRows(ids);
	}
	return "incomplete";
}
