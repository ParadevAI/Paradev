import { db } from "@superset/db/client";
import {
	chatsAgents,
	chatsSessions,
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
import { buildBoxNames } from "../sandbox/environment-build/environment-build";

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

export interface TeardownDev {
	id: string;
	sessions: string[];
}

export interface TeardownDeps {
	settle: (organizationId: string) => Promise<void>;
	workspaces: (organizationId: string) => Promise<TeardownWorkspace[]>;
	archiveWorkspace: (id: string) => Promise<void>;
	deleteWorkspaceRow: (id: string) => Promise<void>;
	environments: (organizationId: string) => Promise<TeardownEnvironment[]>;
	deleteEnvironmentRow: (id: string) => Promise<void>;
	devs: (organizationId: string) => Promise<TeardownDev[]>;
	destroyDev: (dev: TeardownDev) => Promise<void>;
	deleteDevRow: (id: string) => Promise<void>;
	fileBatch: (organizationId: string, limit: number) => Promise<string[]>;
	deleteFileRows: (ids: string[]) => Promise<void>;
	deleteSandbox: (name: string) => Promise<unknown>;
	deleteObjects: (keys: string[]) => Promise<void>;
	providerCallsAllowed: () => boolean;
	now: () => number;
}

/** An image source is shared, so it is never listed. */
export function environmentBoxes(
	environment: { sourceKind: string; sourceRef: string },
	builds: Array<{ id: string; goldenRef: string | null }>,
): string[] {
	const names = new Set<string>();
	if (environment.sourceKind === "fork") names.add(environment.sourceRef);
	for (const build of builds) {
		if (build.goldenRef) names.add(build.goldenRef);
		for (const name of buildBoxNames(build.id)) names.add(name);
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
	devs: async (organizationId) => {
		const rows = await db
			.select({ id: chatsAgents.id, sessionId: chatsSessions.id })
			.from(chatsAgents)
			.leftJoin(chatsSessions, eq(chatsSessions.agentId, chatsAgents.id))
			.where(eq(chatsAgents.organizationId, organizationId));
		const devs = new Map<string, string[]>();
		for (const { id, sessionId } of rows) {
			const sessions = devs.get(id) ?? [];
			if (sessionId) sessions.push(sessionId);
			devs.set(id, sessions);
		}
		return [...devs].map(([id, sessions]) => ({ id, sessions }));
	},
	destroyDev: async ({ id, sessions }) => {
		const { chatsTurnRuntime } = await import(
			"../../router/chats/turns/runtime"
		);
		const runtime = chatsTurnRuntime();
		if (!runtime) return;
		await runtime.boxes.destroy(id);
		for (const sessionId of sessions) {
			await runtime.functionTurns?.deleteSessionLog(sessionId);
		}
	},
	// Its sessions, turns and automations cascade with it.
	deleteDevRow: async (id) => {
		await db.delete(chatsAgents).where(eq(chatsAgents.id, id));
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
 * boxes, its Devs' boxes with their folders and session logs, and its file
 * objects. Usage is settled first, since a deleted box can no longer be
 * metered. Each row goes after its provider data, so a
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

		const devs = await forEachBounded(
			await deps.devs(organizationId),
			expired,
			async (dev) => {
				if (provider) await deps.destroyDev(dev);
				await deps.deleteDevRow(dev.id);
			},
		);
		throwFailures(organizationId, devs.failures);
		if (devs.skipped) return "incomplete";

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
		// A workspace, environment or Dev made while the pass ran gets its own pass.
		const left = await Promise.all([
			deps.workspaces(organizationId),
			deps.environments(organizationId),
			deps.devs(organizationId),
		]);
		if (left.every((rows) => rows.length === 0)) return "done";
	}
}
