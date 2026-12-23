import type { SelectV2Workspace } from "@superset/db/schema";
import { buildHostRoutingKey } from "@superset/shared/host-routing";
import { visibleWorkspaceTags } from "@superset/shared/workspace-tags";
import type {
	HostConnectionState,
	WorkspaceSnapshotPayload,
} from "@superset/workspace-client";
import { get as idbGet, set as idbSet } from "idb-keyval";
import type {
	WorkspaceRemoval,
	WorkspaceRemovalTracker,
} from "./utils/workspaceRemovalTracker";

/**
 * The frozen cloud row shape, widened for host-only capabilities the cloud
 * schema never learned: project-less "session" workspaces (null projectId,
 * type "session").
 */
export type HostShapedWorkspace = Omit<
	SelectV2Workspace,
	"projectId" | "type"
> & {
	/** Null for project-less "session" workspaces. */
	projectId: string | null;
	type: "local" | "worktree" | "session";
	/**
	 * Normalized, sorted tag set. Optional because a row served by an older
	 * host — or restored from a pre-tags IndexedDB snapshot — carries the
	 * field ABSENT; consumers must guard with `== null` / `?? []`.
	 */
	tags?: string[];
	/**
	 * Epoch ms of the newest agent lifecycle event, stamped by the host (it
	 * never moves on metadata writes, unlike `updatedAt`). Optional for the
	 * same reason as `tags`; null when the host predates the column. Merged
	 * items (`HostWorkspaceItem`) always carry it, normalized to null.
	 */
	lastActivityAt?: number | null;
};

/**
 * A workspace row as served by a host (`workspace.list`) — the cloud row
 * shape plus the host-only extras.
 */
export interface HostWorkspaceRow extends HostShapedWorkspace {
	worktreePath: string;
	worktreeExists: boolean;
	/**
	 * Null = live in the sidebar. Set two ways, told apart by the reason:
	 * destroy's tombstone ("merged" | "deleted", only served on
	 * `includeArchived`) and the user's reversible Archive ("user": still a
	 * live row with worktree, branch, and terminals intact, back with
	 * Unarchive). Optional because an older host omits them.
	 */
	archivedAt?: number | null;
	archiveReason?: WorkspaceArchiveReason | null;
}

export type WorkspaceArchiveReason = "merged" | "deleted" | "user";

/** Destroyed, or being destroyed: a tombstone kept for the board's history. */
export function isTombstonedWorkspace(
	row: Pick<HostWorkspaceRow, "archivedAt" | "archiveReason">,
): boolean {
	return row.archivedAt != null && row.archiveReason !== "user";
}

/** Put away by the user; reversible, worktree and terminals intact. */
export function isUserArchivedWorkspace(
	row: Pick<HostWorkspaceRow, "archivedAt" | "archiveReason">,
): boolean {
	return row.archivedAt != null && row.archiveReason === "user";
}

/** Merged item returned by useHostWorkspaces. */
export interface HostWorkspaceItem extends HostShapedWorkspace {
	worktreePath?: string;
	worktreeExists?: boolean;
	lastActivityAt: number | null;
	/** False when the host didn't answer. */
	hostReachable: boolean;
	/** See HostWorkspaceRow; normalized to null for an older host. */
	archivedAt: number | null;
	archiveReason: WorkspaceArchiveReason | null;
}

interface HostWorkspacesQueryTarget {
	machineId: string;
	organizationId: string;
	/** Null when the host is known but unreachable (offline remote). */
	hostUrl: string | null;
	isLocal: boolean;
	/**
	 * A cloud workspace's sandbox, addressed by a brokered URL rather than by
	 * machine identity. Its `machineId` is the cloud workspace's own id — the
	 * sandbox reports an internal one that means nothing to this client.
	 */
	isSandbox?: boolean;
}

interface HostRowForTargets {
	organizationId: string;
	machineId: string;
	isOnline: boolean;
}

export function getHostWorkspacesQueryKey(
	target: Pick<HostWorkspacesQueryTarget, "machineId" | "organizationId">,
) {
	// Host identity (org + machine), never hostUrl: the local port moves on
	// restarts and a URL-keyed cache goes cold bar-wide every time. The
	// queryFn resolves the current URL from the target at fetch time.
	return [
		"host-service",
		"workspaces",
		"list",
		target.organizationId,
		target.machineId,
	] as const;
}

/** The removal tracker's key: the same host identity as the query key. */
export function toRemovalTrackerTarget({
	organizationId,
	machineId,
}: Pick<HostWorkspacesQueryTarget, "machineId" | "organizationId">) {
	return { organizationId, machineId };
}

type WorkspaceRemovalListener = (removal: WorkspaceRemoval) => void;

const logListenerError = (error: unknown) =>
	console.error("[workspaceRemovals] listener failed:", error);

/**
 * Feeds a removal tracker only while something listens: the first subscribe
 * creates it, the last unsubscribe disposes it, and with no listener the
 * answers and events are dropped.
 */
export function createWorkspaceRemovalSubscriptions(
	createTracker: (
		onRemoval: WorkspaceRemovalListener,
	) => WorkspaceRemovalTracker,
	reportListenerError: (error: unknown) => void = logListenerError,
): Omit<WorkspaceRemovalTracker, "dispose"> & {
	subscribe: (listener: WorkspaceRemovalListener) => () => void;
} {
	const listeners = new Set<WorkspaceRemovalListener>();
	let tracker: WorkspaceRemovalTracker | null = null;
	return {
		subscribe(listener) {
			listeners.add(listener);
			tracker ??= createTracker((removal) => {
				for (const notify of listeners) {
					try {
						notify(removal);
					} catch (error) {
						reportListenerError(error);
					}
				}
			});
			return () => {
				listeners.delete(listener);
				if (listeners.size > 0) return;
				tracker?.dispose();
				tracker = null;
			};
		},
		applyAnswer: (target, rows) => tracker?.applyAnswer(target, rows),
		applyEvent: (target, workspaceId, event) =>
			tracker?.applyEvent(target, workspaceId, event),
		applySnapshot: (target, rows) => tracker?.applySnapshot(target, rows),
	};
}

/**
 * Every source instance of a window connects to the same subscriptions, so an
 * answer fetched by a subscriber-less instance still reaches the listeners.
 */
export function createWorkspaceRemovalHub(
	createTracker: (
		onRemoval: WorkspaceRemovalListener,
	) => WorkspaceRemovalTracker,
) {
	const shared = createWorkspaceRemovalSubscriptions(createTracker);
	return { connect: () => shared };
}

export function feedsRemovalTracker(
	target: Pick<HostWorkspacesQueryTarget, "isSandbox">,
): boolean {
	return !target.isSandbox;
}

/**
 * One target per known host: the local host always (direct URL), remote
 * hosts via relay when online, and a null-URL placeholder when offline.
 * Plus, at most, the one sandbox behind the workspace that is open.
 */
export function deriveHostWorkspacesQueryTargets({
	activeHostUrl,
	hosts,
	machineId,
	relayUrl,
	fallbackOrganizationId,
	openSandbox = null,
}: {
	activeHostUrl: string | null;
	hosts: HostRowForTargets[];
	machineId: string | null;
	relayUrl: string;
	/** Org for the synthesized local target — see derivePullRequestQueryTargets. */
	fallbackOrganizationId?: string | null;
	/** The open cloud workspace's sandbox — never the whole cloud list, see useHostWorkspacesSource. */
	openSandbox?: {
		workspaceId: string;
		organizationId: string;
		url: string;
	} | null;
}): HostWorkspacesQueryTarget[] {
	const targets: HostWorkspacesQueryTarget[] = hosts.map((host) => {
		const isLocal = host.machineId === machineId;
		const hostUrl = isLocal
			? activeHostUrl
			: host.isOnline
				? `${relayUrl}/hosts/${buildHostRoutingKey(host.organizationId, host.machineId)}`
				: null;
		return {
			machineId: host.machineId,
			organizationId: host.organizationId,
			hostUrl,
			isLocal,
		};
	});

	// The local host may not have a v2_hosts row yet (fresh install, stale
	// Electric); it is still queryable directly.
	if (
		machineId &&
		activeHostUrl &&
		!targets.some((target) => target.machineId === machineId)
	) {
		targets.push({
			machineId,
			organizationId: hosts[0]?.organizationId ?? fallbackOrganizationId ?? "",
			hostUrl: activeHostUrl,
			isLocal: true,
		});
	}

	if (openSandbox) {
		targets.push({
			machineId: openSandbox.workspaceId,
			organizationId: openSandbox.organizationId,
			hostUrl: openSandbox.url,
			isLocal: false,
			isSandbox: true,
		});
	}

	return targets;
}

const SNAPSHOT_KEY_PREFIX = "host-workspaces:v1";

function snapshotKey(organizationId: string, machineId: string): string {
	return `${SNAPSHOT_KEY_PREFIX}:${organizationId}:${machineId}`;
}

/**
 * Last-seen per-host snapshots in IndexedDB. Dates survive the structured
 * clone, so rows round-trip as-is. Only affects offline visibility of
 * remote hosts — the local host answers live even offline. Persistence
 * failures are deliberately swallowed: the snapshot is a best-effort cache
 * and every failure mode degrades to "fetch live next time".
 */
export async function loadHostWorkspacesSnapshot(
	organizationId: string,
	machineId: string,
): Promise<HostWorkspaceRow[] | undefined> {
	if (!organizationId) return undefined;
	try {
		const rows = await idbGet<HostWorkspaceRow[]>(
			snapshotKey(organizationId, machineId),
		);
		return rows?.map(normalizeServedWorkspaceRow);
	} catch {
		return undefined;
	}
}

/**
 * Hosts before the local-workspace model served the checkout row as
 * `type: "main"`; a snapshot saved from one, or a remote host still on that
 * version, is read as the local workspace it always was.
 */
export function normalizeServedWorkspaceRow<
	Row extends { type: HostShapedWorkspace["type"] | "main" },
>(row: Row): Row & { type: HostShapedWorkspace["type"] } {
	if (row.type !== "main") {
		return row as Row & { type: HostShapedWorkspace["type"] };
	}
	return { ...row, type: "local" };
}

export function saveHostWorkspacesSnapshot(
	organizationId: string,
	machineId: string,
	rows: HostWorkspaceRow[],
): void {
	if (!organizationId) return;
	void idbSet(snapshotKey(organizationId, machineId), rows).catch(() => {});
}

/**
 * Whether a connection-status transition means the socket came back up after
 * being down. Events broadcast while down are unrecoverable (the bus has no
 * replay), so every open after the first is a potential gap and the host's
 * mirrors must resync. Keyed on "has opened before", not the previous state:
 * a manual `reconnect()` publishes "connecting" (same as the initial dial)
 * before reopening, so state pairs can't distinguish retry from boot. The
 * first open is not a reopen — the queries' first fetch covers it.
 */
export function isEventBusReopen(
	hasOpenedBefore: boolean,
	next: HostConnectionState,
): boolean {
	return next === "open" && hasOpenedBefore;
}

/**
 * Apply a workspace:changed event to a host's cached list. Created/updated
 * upsert from the event's snapshot payload; deleted removes the row.
 *
 * The host broadcasts one snapshot to every client, so it carries every
 * user's tags with their creators; `viewerUserId` keeps this client's own,
 * matching what `workspace.list` already served it.
 */
export function applyWorkspaceChangedEvent(
	rows: HostWorkspaceRow[] | undefined,
	event: {
		eventType: "created" | "updated" | "deleted";
		workspace: WorkspaceSnapshotPayload | null;
	},
	host: { organizationId: string; machineId: string },
	workspaceId: string,
	/** Null while the session is unresolved — not "no identity". */
	viewerUserId: string | null,
): HostWorkspaceRow[] | undefined {
	if (event.eventType === "deleted") {
		if (!rows) return rows;
		const next = rows.filter((row) => row.id !== workspaceId);
		return next.length === rows.length ? rows : next;
	}
	const snapshot = event.workspace;
	if (!snapshot) return rows;
	const existing = rows?.find((row) => row.id === snapshot.id);
	const nextRow: HostWorkspaceRow = {
		id: snapshot.id,
		organizationId: host.organizationId,
		projectId: snapshot.projectId,
		hostId: host.machineId,
		name: snapshot.name,
		branch: snapshot.branch,
		type: normalizeServedWorkspaceRow(snapshot).type,
		createdByUserId: snapshot.createdByUserId,
		taskId: snapshot.taskId,
		// Runtime-optional despite the payload type: an older host's events
		// carry no tags — keep the row's last known set rather than wiping it.
		// A host that predates tag creators sends only the union and can't
		// tell whose is whose; show it as before rather than nothing.
		tags: snapshot.tagAssignments
			? viewerUserId === null
				? // The session hasn't resolved yet: nobody's tags are ours to
					// show (or persist), so keep what the row already had.
					(existing?.tags ?? [])
				: visibleWorkspaceTags(snapshot.tagAssignments, viewerUserId)
			: (snapshot.tags ?? existing?.tags),
		createdAt: new Date(snapshot.createdAt),
		updatedAt: new Date(snapshot.updatedAt),
		// Same runtime-optionality as tags: an older host's events omit it, so
		// keep the row's last known stamp rather than wiping it.
		lastActivityAt: snapshot.lastActivityAt ?? existing?.lastActivityAt ?? null,
		// Absent (older host) keeps the cached value; null is a real value —
		// an unarchive broadcasts `archivedAt: null` and must clear it.
		archivedAt:
			snapshot.archivedAt !== undefined
				? snapshot.archivedAt
				: (existing?.archivedAt ?? null),
		archiveReason:
			snapshot.archiveReason !== undefined
				? snapshot.archiveReason
				: (existing?.archiveReason ?? null),
		worktreePath: snapshot.worktreePath,
		// A host broadcasting created/updated just acted on the worktree;
		// keep a known value over assuming.
		worktreeExists: existing?.worktreeExists ?? true,
	};
	if (!rows) return [nextRow];
	return existing
		? rows.map((row) => (row.id === nextRow.id ? nextRow : row))
		: [...rows, nextRow];
}

/**
 * The one place a served/cached row becomes a consumer-facing item: fields
 * an older host (or an older snapshot) omits are normalized here so nothing
 * downstream has to know which host version produced the row.
 */
export function toHostWorkspaceItem(
	row: HostWorkspaceRow,
	hostReachable: boolean,
): HostWorkspaceItem {
	return {
		...row,
		lastActivityAt: row.lastActivityAt ?? null,
		archivedAt: row.archivedAt ?? null,
		archiveReason: row.archiveReason ?? null,
		hostReachable,
	};
}

/**
 * The inverse of toHostWorkspaceItem: a merged item back in the cached row
 * shape `upsertWorkspace` wants. The merge-time `hostReachable` decoration
 * is dropped; the two row-only fields default the way an optimistic create
 * does, since only a not-yet-served optimistic item can lack them.
 */
export function toHostWorkspaceRow(item: HostWorkspaceItem): HostWorkspaceRow {
	const { hostReachable: _hostReachable, ...row } = item;
	return {
		...row,
		worktreePath: row.worktreePath ?? "",
		worktreeExists: row.worktreeExists ?? true,
	};
}

/**
 * Split merged items into the live sidebar set and the user-archived set.
 * Both are live host rows (the host never serves tombstones here); only
 * the "user" archive reason tells them apart. Every existing `.workspaces`
 * consumer — sidebar, palette, hotkeys, navigation — hides archived rows
 * through this one seam.
 */
export function splitArchivedWorkspaces(items: HostWorkspaceItem[]): {
	workspaces: HostWorkspaceItem[];
	archivedWorkspaces: HostWorkspaceItem[];
} {
	const workspaces: HostWorkspaceItem[] = [];
	const archivedWorkspaces: HostWorkspaceItem[] = [];
	for (const item of items) {
		if (isUserArchivedWorkspace(item)) archivedWorkspaces.push(item);
		else workspaces.push(item);
	}
	return { workspaces, archivedWorkspaces };
}

/**
 * Merge per-host results. A host that answered is authoritative for its
 * rows — a deleted row must not resurrect.
 */
export function mergeHostWorkspaces({
	hostResults,
}: {
	hostResults: Array<{
		target: HostWorkspacesQueryTarget;
		rows: HostWorkspaceRow[] | undefined;
		reachable: boolean;
	}>;
}): HostWorkspaceItem[] {
	const items: HostWorkspaceItem[] = [];
	const seenIds = new Set<string>();

	for (const result of hostResults) {
		if (!result.rows) continue;
		for (const row of result.rows) {
			if (seenIds.has(row.id)) continue;
			seenIds.add(row.id);
			items.push(toHostWorkspaceItem(row, result.reachable));
		}
	}

	return items;
}
