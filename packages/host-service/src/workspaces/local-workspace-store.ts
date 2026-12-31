import { randomUUID } from "node:crypto";
import { isTelemetryEnabled } from "@superset/agent-setup/telemetry";
import hostServicePackageJson from "@superset/host-service/package.json" with {
	type: "json",
};
import { getHostId } from "@superset/shared/host-info";
import {
	isWorkspaceTagVisibleTo,
	normalizeWorkspaceTags,
	visibleWorkspaceTags,
	type WorkspaceTagAssignment,
} from "@superset/shared/workspace-tags";
import { and, eq, inArray, isNull, type SQL } from "drizzle-orm";
import type { HostDb } from "../db";
import {
	workspaceArchiveDefaults,
	workspaces,
	workspaceTags,
} from "../db/schema";
import type { EventBus } from "../events";
import type { WorkspaceSnapshot } from "../events/types";
import { normalizeWorktreePath } from "../trpc/router/workspace-creation/shared/worktree-list";
import type { ApiClient } from "../types";
import type {
	ArchiveWorkspaceSource,
	UnarchiveWorkspaceSource,
} from "./archive-sources";
import {
	type ArchiveState,
	assertWorkspaceOwner,
	DEFAULT_ARCHIVED_WORKSPACE_RETENTION_HOURS,
	isTombstoned,
	LIVE_ARCHIVE_STATE,
	notTombstoned,
	type TombstoneReason,
	USER_ARCHIVE_REASON,
	userArchived,
} from "./archive-state";

import {
	keepWorkspaceBranch,
	setWorkspaceNamingState,
	type WorkspaceNamingState,
} from "./workspace-naming-state";
import { cancelWorkspaceTitleJob } from "./workspace-title-jobs";

export type HostWorkspaceRow = typeof workspaces.$inferSelect;

/**
 * `api`/`organizationId`/`clientMachineId` mirror `HostServiceContext` field
 * names so a full request context satisfies this interface as-is. When `api`
 * is absent the store still works but skips telemetry.
 */
export interface WorkspaceStoreContext {
	db: HostDb;
	eventBus: EventBus;
	api?: ApiClient;
	organizationId?: string;
	clientMachineId?: string;
	telemetryOff?: boolean;
	/** The acting user; tags they write are theirs (see `workspaceTags`). */
	userId?: string;
}

/**
 * Stored value for a tag whose creator is unknown (`workspaceTags` keeps the
 * column NOT NULL so it can sit in the primary key). Never leaves the store:
 * assignments surface it as null.
 */
const UNKNOWN_TAG_CREATOR = "";

function toStoredTagCreator(userId: string | null | undefined): string {
	return userId ?? UNKNOWN_TAG_CREATOR;
}

function fromStoredTagCreator(stored: string): string | null {
	return stored === UNKNOWN_TAG_CREATOR ? null : stored;
}

/**
 * Workspaces have no cloud mirror since local-first (#5731), so the host
 * relays workspace lifecycle events through `analytics.captureEvent`.
 */
function trackWorkspaceEvent(
	ctx: WorkspaceStoreContext,
	event:
		| "workspace_created"
		| "workspace_deleted"
		| "workspace_archived"
		| "workspace_unarchived",
	row: HostWorkspaceRow,
	extra: Record<string, string | number | boolean | null> = {},
): void {
	if (!ctx.api || ctx.telemetryOff || !isTelemetryEnabled()) return;
	const clientMachineId = ctx.clientMachineId ?? getHostId();
	try {
		void ctx.api.analytics.captureEvent
			.mutate({
				source: "host_service",
				event,
				properties: {
					workspace_id: row.id,
					project_id: row.projectId,
					organization_id: ctx.organizationId ?? null,
					host_id: getHostId(),
					branch: row.branch,
					type: row.type,
					host_kind: clientMachineId === getHostId() ? "local" : "remote",
					client_machine_id: clientMachineId,
					host_service_version: hostServicePackageJson.version,
					...extra,
				},
			})
			.catch(() => {});
	} catch {
		// Telemetry must never fail the workspace operation.
	}
}

/**
 * The workspace row shape the host serves: the frozen cloud column set,
 * kept so consumers written against the old cloud rows keep working now
 * that the host answers from its own table.
 */
export interface CloudShapedWorkspace {
	id: string;
	organizationId: string;
	/** Null for project-less "session" workspaces. */
	projectId: string | null;
	hostId: string;
	name: string;
	branch: string;
	type: "local" | "worktree" | "session";
	createdByUserId: string | null;
	taskId: string | null;
	createdAt: Date;
	updatedAt: Date;
}

export function toWorkspaceSnapshot(
	row: HostWorkspaceRow,
	tagAssignments: WorkspaceTagAssignment[],
): WorkspaceSnapshot {
	return {
		id: row.id,
		projectId: row.projectId,
		name: row.name || row.branch,
		branch: row.branch,
		type: row.type,
		worktreePath: row.worktreePath,
		taskId: row.taskId,
		createdByUserId: row.createdByUserId,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt || row.createdAt,
		lastActivityAt: row.lastActivityAt,
		archivedAt: row.archivedAt ?? null,
		archiveReason: row.archiveReason ?? null,
		// A broadcast reaches every connected client, whoever they are, so
		// the snapshot carries who applied each tag and each client keeps its
		// own. `tags` stays the full union for consumers that predate that.
		tags: visibleWorkspaceTags(tagAssignments, null),
		tagAssignments,
	};
}

/** Every tag on a workspace with its creator, whoever is asking. */
export function getWorkspaceTagAssignments(
	db: HostDb,
	workspaceId: string,
): WorkspaceTagAssignment[] {
	return db
		.select({
			tag: workspaceTags.tag,
			createdByUserId: workspaceTags.createdByUserId,
		})
		.from(workspaceTags)
		.where(eq(workspaceTags.workspaceId, workspaceId))
		.all()
		.map((row) => ({
			tag: row.tag,
			createdByUserId: fromStoredTagCreator(row.createdByUserId),
		}));
}

/**
 * A workspace's tags as `viewerUserId` sees them (their own plus any with
 * no known creator), already-normalized in storage, read back sorted.
 */
export function getWorkspaceTags(
	db: HostDb,
	workspaceId: string,
	viewerUserId: string | null | undefined,
): string[] {
	return visibleWorkspaceTags(
		getWorkspaceTagAssignments(db, workspaceId),
		viewerUserId,
	);
}

/**
 * Batch tag lookup for list responses, scoped to the viewer like
 * {@link getWorkspaceTags}; ids absent from the map have none they can see.
 */
export function getWorkspaceTagsByWorkspaceId(
	db: HostDb,
	workspaceIds: string[],
	viewerUserId: string | null | undefined,
): Map<string, string[]> {
	const byWorkspace = new Map<string, string[]>();
	if (workspaceIds.length === 0) return byWorkspace;
	const rows = db
		.select({
			workspaceId: workspaceTags.workspaceId,
			tag: workspaceTags.tag,
			createdByUserId: workspaceTags.createdByUserId,
		})
		.from(workspaceTags)
		.where(inArray(workspaceTags.workspaceId, workspaceIds))
		.all();
	for (const row of rows) {
		if (
			!isWorkspaceTagVisibleTo(
				fromStoredTagCreator(row.createdByUserId),
				viewerUserId,
			)
		) {
			continue;
		}
		const tags = byWorkspace.get(row.workspaceId);
		if (tags) {
			tags.push(row.tag);
		} else {
			byWorkspace.set(row.workspaceId, [row.tag]);
		}
	}
	for (const tags of byWorkspace.values()) tags.sort();
	return byWorkspace;
}

export function toCloudShape(
	row: HostWorkspaceRow,
	organizationId: string,
): CloudShapedWorkspace {
	return {
		id: row.id,
		organizationId,
		projectId: row.projectId,
		hostId: getHostId(),
		// Rows that predate local ownership have an empty name until the
		// backfill sweep fills it; branch is the honest fallback.
		name: row.name || row.branch,
		branch: row.branch,
		type: row.type,
		createdByUserId: row.createdByUserId,
		taskId: row.taskId,
		createdAt: new Date(row.createdAt),
		updatedAt: new Date(row.updatedAt || row.createdAt),
	};
}

export function getLocalWorkspace(
	db: HostDb,
	id: string,
): HostWorkspaceRow | undefined {
	return db.query.workspaces.findFirst({ where: eq(workspaces.id, id) }).sync();
}

export function findLiveWorkspaceAtPath(
	db: HostDb,
	path: string,
	filter?: SQL,
) {
	const rows = db
		.select({ id: workspaces.id, worktreePath: workspaces.worktreePath })
		.from(workspaces)
		.where(and(notTombstoned, filter))
		.all();
	const exact = rows.find(({ worktreePath }) => worktreePath === path);
	if (exact || rows.length === 0) return exact;

	// A live owner may use a symlinked parent, e.g. /tmp and /private/tmp.
	const target = normalizeWorktreePath(path);
	return rows.find(
		({ worktreePath }) => normalizeWorktreePath(worktreePath) === target,
	);
}

export interface InsertLocalWorkspaceValues {
	id?: string;
	/** Null for project-less "session" workspaces. */
	projectId: string | null;
	worktreePath: string;
	branch: string;
	name: string;
	type?: "local" | "worktree" | "session";
	taskId?: string | null;
	createdByUserId?: string | null;
	tags?: string[];
}

/**
 * Insert a fully-populated local workspace row (host mints the id when the
 * caller didn't) and broadcast `workspace:changed`.
 */
export function insertLocalWorkspace(
	ctx: WorkspaceStoreContext,
	values: InsertLocalWorkspaceValues,
): HostWorkspaceRow {
	const now = Date.now();
	const id = values.id ?? randomUUID();
	const tags = normalizeWorkspaceTags(values.tags);
	ctx.db.transaction((tx) => {
		tx.insert(workspaces)
			.values({
				id,
				projectId: values.projectId,
				worktreePath: values.worktreePath,
				branch: values.branch,
				name: values.name,
				type: values.type ?? "worktree",
				taskId: values.taskId ?? null,
				createdByUserId: values.createdByUserId ?? ctx.userId ?? null,
				createdAt: now,
				updatedAt: now,
			})
			.run();
		if (tags.length > 0) {
			// Adoption paths don't stamp the row's creator, but the tags are
			// still the acting user's — never let them fall through as public.
			const createdByUserId = toStoredTagCreator(
				values.createdByUserId ?? ctx.userId,
			);
			tx.insert(workspaceTags)
				.values(
					tags.map((tag) => ({
						workspaceId: id,
						tag,
						createdByUserId,
						createdAt: now,
					})),
				)
				.run();
		}
	});
	const row = getLocalWorkspace(ctx.db, id);
	if (!row) throw new Error(`Workspace insert readback failed: ${id}`);
	emitWorkspaceChanged(ctx, "created", row);
	trackWorkspaceEvent(ctx, "workspace_created", row);
	return row;
}

export interface UpdateLocalWorkspacePatch {
	name?: string;
	branch?: string;
	/**
	 * Only the AI naming job sets this, which marks its own name/branch
	 * writes as automatic. Every other name/branch write is a user edit and
	 * ends automatic naming for that side.
	 */
	autoNaming?: WorkspaceNamingState | null;
	worktreePath?: string;
	taskId?: string | null;
	projectId?: string;
	/**
	 * Full replacement of the acting user's tag set (`ctx.userId`); already-
	 * normalized by the caller. Other users' tags on the workspace are
	 * untouched — they were never in the set the caller read back.
	 */
	tags?: string[];
}

/**
 * Patch a local row and bump `updatedAt`. Only a live row is broadcast: clients
 * dropped an archived row on its `deleted` event, and `updated` adds it back.
 */
export function updateLocalWorkspace(
	ctx: WorkspaceStoreContext,
	id: string,
	patch: UpdateLocalWorkspacePatch,
): HostWorkspaceRow | undefined {
	const existing = getLocalWorkspace(ctx.db, id);
	if (!existing) return undefined;
	const { tags, autoNaming, ...columns } = patch;
	const userEdit =
		autoNaming === undefined &&
		(patch.name !== undefined || patch.branch !== undefined);
	const normalizedTags =
		tags === undefined ? undefined : normalizeWorkspaceTags(tags);
	// Tag replacement is delete-then-insert; the transaction keeps a throw
	// between them from losing the whole set.
	ctx.db.transaction((tx) => {
		tx.update(workspaces)
			.set({
				...columns,
				updatedAt: Date.now(),
			})
			.where(eq(workspaces.id, id))
			.run();
		if (normalizedTags !== undefined) {
			const createdByUserId = toStoredTagCreator(ctx.userId);
			// The caller read back its own tags plus the creator-less ones and
			// sends the whole set back, so both are what gets replaced; a
			// caller with no identity read everything and replaces everything.
			tx.delete(workspaceTags)
				.where(
					ctx.userId == null
						? eq(workspaceTags.workspaceId, id)
						: and(
								eq(workspaceTags.workspaceId, id),
								inArray(workspaceTags.createdByUserId, [
									createdByUserId,
									UNKNOWN_TAG_CREATOR,
								]),
							),
				)
				.run();
			if (normalizedTags.length > 0) {
				const now = Date.now();
				tx.insert(workspaceTags)
					.values(
						normalizedTags.map((tag) => ({
							workspaceId: id,
							tag,
							createdByUserId,
							createdAt: now,
						})),
					)
					.run();
			}
		}
	});
	if (autoNaming !== undefined) setWorkspaceNamingState(ctx.db, id, autoNaming);
	else if (userEdit) {
		cancelWorkspaceTitleJob(ctx.db, id);
		if (patch.name !== undefined) setWorkspaceNamingState(ctx.db, id, null);
		else keepWorkspaceBranch(ctx.db, id);
	}
	const row = getLocalWorkspace(ctx.db, id);
	if (row && !isTombstoned(row)) emitWorkspaceChanged(ctx, "updated", row);
	return row;
}

/** Hard-delete a local row and broadcast. Idempotent. The destroy pipeline
 * tombstones via `tombstoneLocalWorkspace` instead — this remains only for
 * phantom-row cleanup (adopt-existing-worktree conflicts). */
export function deleteLocalWorkspace(
	ctx: WorkspaceStoreContext,
	id: string,
): void {
	const existing = getLocalWorkspace(ctx.db, id);
	ctx.db.delete(workspaces).where(eq(workspaces.id, id)).run();
	if (existing) emitLocalWorkspaceDeleted(ctx, existing);
}

/** Broadcast/track a row deleted by a larger transaction (for example project removal). */
export function emitLocalWorkspaceDeleted(
	ctx: WorkspaceStoreContext,
	row: HostWorkspaceRow,
): void {
	cancelWorkspaceTitleJob(ctx.db, row.id);
	setWorkspaceNamingState(ctx.db, row.id, null);
	ctx.eventBus.broadcastWorkspaceChanged({
		workspaceId: row.id,
		eventType: "deleted",
		workspace: null,
		occurredAt: Date.now(),
	});
	trackWorkspaceEvent(ctx, "workspace_deleted", row);
	ctx.eventBus.rememberHardDeletion(row.id);
	ctx.eventBus.broadcastWorkspaceDeletionCommitted(row.id);
}

/**
 * Tombstone a local row instead of deleting it. Broadcasts the same
 * `deleted` event shape as a hard delete so every existing consumer drops
 * the row identically; the row itself survives for the board's
 * Merged/Deleted history. Idempotent — re-tombstoning keeps the original
 * timestamp and reason.
 *
 * Returns the state to put back if the destroy fails: the row as it was
 * (live, or archived by the user), or live for a row that was already a
 * tombstone, so a retried delete that fails again still revives it as
 * retryable instead of leaving orphan disk state invisible.
 */
export function tombstoneLocalWorkspace(
	ctx: WorkspaceStoreContext,
	id: string,
	reason: TombstoneReason,
): ArchiveState | undefined {
	const existing = getLocalWorkspace(ctx.db, id);
	if (!existing) return undefined;
	const previous: ArchiveState = isTombstoned(existing)
		? LIVE_ARCHIVE_STATE
		: {
				archivedAt: existing.archivedAt,
				archiveReason: existing.archiveReason,
			};
	if (!isTombstoned(existing)) {
		ctx.db
			.update(workspaces)
			.set({
				archivedAt: Date.now(),
				archiveReason: reason,
				updatedAt: Date.now(),
			})
			.where(eq(workspaces.id, id))
			.run();
	}
	cancelWorkspaceTitleJob(ctx.db, id);
	setWorkspaceNamingState(ctx.db, id, null);
	ctx.eventBus.broadcastWorkspaceChanged({
		workspaceId: id,
		eventType: "deleted",
		workspace: null,
		occurredAt: Date.now(),
	});
	// Telemetry deliberately NOT emitted here: the destroy can still fail
	// and restore the row. The pipeline calls trackWorkspaceDeleted once the
	// physical cleanup actually commits.
	return previous;
}

/** Emit the deletion telemetry event — called by the destroy pipeline
 * after physical cleanup succeeds, so failed/retried destroys count once. */
export function trackWorkspaceDeleted(
	ctx: WorkspaceStoreContext,
	row: HostWorkspaceRow,
): void {
	trackWorkspaceEvent(ctx, "workspace_deleted", row);
}

/**
 * Put a tombstoned row back — the destroy pipeline failed after the
 * mark-first commit, so the workspace returns to what it was (live and
 * retryable, or archived by the user, per `previous`). Broadcasts `created`
 * so list patchers that dropped the row on the tombstone event re-add it.
 * Idempotent.
 */
export function restoreLocalWorkspaceTombstone(
	ctx: WorkspaceStoreContext,
	id: string,
	previous: ArchiveState,
): void {
	const existing = getLocalWorkspace(ctx.db, id);
	if (!existing) return;
	if (isTombstoned(existing)) {
		ctx.db
			.update(workspaces)
			.set({
				archivedAt: previous.archivedAt,
				archiveReason: previous.archiveReason,
				...(previous.archivedAt == null ? { teardownRanAt: null } : {}),
				updatedAt: Date.now(),
			})
			.where(eq(workspaces.id, id))
			.run();
	}
	const row = getLocalWorkspace(ctx.db, id);
	if (row) emitWorkspaceChanged(ctx, "created", row);
}

/**
 * Reversible user-facing "Archive": stamps `archivedAt` with reason "user"
 * so the row leaves the sidebar and every live list, while the worktree,
 * branch, and terminal sessions stay exactly as they are (the archived-
 * workspace stop suspends the terminals and closes the chats after a grace
 * period). Not a
 * tombstone — `tombstoneLocalWorkspace` is the destroy commit point and broadcasts
 * `deleted`; this broadcasts a normal `updated` so clients move the row
 * between lists instead of dropping it. Idempotent: an already-archived row
 * keeps its timestamp, broadcasts nothing, and does not count again in
 * analytics; a tombstone is never touched (the router refuses it first).
 */
export function archiveLocalWorkspace(
	ctx: WorkspaceStoreContext,
	id: string,
	source: ArchiveWorkspaceSource,
): HostWorkspaceRow | undefined {
	const existing = getLocalWorkspace(ctx.db, id);
	if (!existing) return undefined;
	assertWorkspaceOwner(existing, ctx.userId);
	// Conditional write, not read-then-write: two archive requests landing in
	// the same tick (hover button + hotkey, bulk + single) must broadcast and
	// count exactly once.
	const now = Date.now();
	const changed = ctx.db.transaction((tx) => {
		const archived = tx
			.update(workspaces)
			.set({
				archivedAt: now,
				archiveReason: USER_ARCHIVE_REASON,
				updatedAt: now,
			})
			.where(and(eq(workspaces.id, id), isNull(workspaces.archivedAt)))
			.returning({ id: workspaces.id })
			.get();
		if (!archived) return false;
		const defaults = {
			archivedAt: now,
			retentionHours: DEFAULT_ARCHIVED_WORKSPACE_RETENTION_HOURS,
		};
		tx.insert(workspaceArchiveDefaults)
			.values({ workspaceId: id, ...defaults })
			.onConflictDoUpdate({
				target: workspaceArchiveDefaults.workspaceId,
				set: defaults,
			})
			.run();
		return true;
	});
	if (!changed) return existing;
	const row = getLocalWorkspace(ctx.db, id);
	if (!row) return undefined;
	emitWorkspaceChanged(ctx, "updated", row);
	trackWorkspaceEvent(ctx, "workspace_archived", row, { source });
	return row;
}

/** Clear a user archive and broadcast `updated`. Idempotent; a tombstone
 * is never revived here (that is `restoreLocalWorkspaceTombstone`'s job). */
export function unarchiveLocalWorkspace(
	ctx: WorkspaceStoreContext,
	id: string,
	source: UnarchiveWorkspaceSource,
): HostWorkspaceRow | undefined {
	const existing = getLocalWorkspace(ctx.db, id);
	if (!existing) return undefined;
	assertWorkspaceOwner(existing, ctx.userId);
	const changed = ctx.db
		.update(workspaces)
		.set({ archivedAt: null, archiveReason: null, updatedAt: Date.now() })
		.where(and(eq(workspaces.id, id), userArchived))
		.returning({ id: workspaces.id })
		.all();
	if (changed.length === 0) return existing;
	const row = getLocalWorkspace(ctx.db, id);
	if (!row) return undefined;
	emitWorkspaceChanged(ctx, "updated", row);
	trackWorkspaceEvent(ctx, "workspace_unarchived", row, { source });
	return row;
}

/**
 * Agent hooks fire on every tool call; one write per burst is plenty for a
 * "last active" ranking, and it keeps a chatty agent from broadcasting a
 * workspace:changed per tool use.
 */
export const WORKSPACE_ACTIVITY_THROTTLE_MS = 30_000;

/**
 * Record agent activity on a live workspace: stamp `lastActivityAt` and
 * broadcast the row as `updated`. The first event after a quiet period
 * writes immediately; further events inside the throttle window are
 * dropped. Only `lastActivityAt` moves — `updatedAt` stays a metadata
 * signal, and no analytics fire (unlike create/delete, a touch is not a
 * workspace lifecycle event).
 *
 * Returns whether a write happened, for the caller's own bookkeeping.
 */
export function touchLocalWorkspaceActivity(
	ctx: Pick<WorkspaceStoreContext, "db" | "eventBus">,
	id: string,
	occurredAt: number,
): boolean {
	const existing = getLocalWorkspace(ctx.db, id);
	if (!existing || isTombstoned(existing)) return false;
	if (
		existing.lastActivityAt != null &&
		occurredAt - existing.lastActivityAt < WORKSPACE_ACTIVITY_THROTTLE_MS
	) {
		return false;
	}
	ctx.db
		.update(workspaces)
		.set({ lastActivityAt: occurredAt })
		.where(eq(workspaces.id, id))
		.run();
	emitWorkspaceChanged(ctx, "updated", {
		...existing,
		lastActivityAt: occurredAt,
	});
	return true;
}

function emitWorkspaceChanged(
	ctx: Pick<WorkspaceStoreContext, "db" | "eventBus">,
	eventType: "created" | "updated",
	row: HostWorkspaceRow,
): void {
	ctx.eventBus.broadcastWorkspaceChanged({
		workspaceId: row.id,
		eventType,
		workspace: toWorkspaceSnapshot(
			row,
			getWorkspaceTagAssignments(ctx.db, row.id),
		),
		occurredAt: Date.now(),
	});
}
