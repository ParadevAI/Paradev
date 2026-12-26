import { describe, expect, it } from "bun:test";
import type { WorkspaceSnapshotPayload } from "@superset/workspace-client";
import {
	applyWorkspaceChangedEvent,
	createWorkspaceRemovalHub,
	createWorkspaceRemovalSubscriptions,
	feedsRemovalTracker,
	type HostWorkspaceItem,
	isEventBusReopen,
	mergeHostWorkspaces,
	splitArchivedWorkspaces,
	toHostWorkspaceItem,
	toRemovalTrackerTarget,
} from "./useHostWorkspaces.utils";
import {
	createWorkspaceRemovalTracker,
	type RemovalTrackerTimer,
	type WorkspaceRemoval,
	type WorkspaceRemovalTracker,
} from "./utils/workspaceRemovalTracker";

function manualTimer() {
	const due = new Set<() => void>();
	const timer: RemovalTrackerTimer = {
		setTimeout(callback) {
			due.add(callback);
			return callback;
		},
		clearTimeout(handle) {
			due.delete(handle as () => void);
		},
	};
	const passGrace = () => {
		for (const callback of [...due]) {
			due.delete(callback);
			callback();
		}
	};
	return { timer, passGrace };
}

const HOST = { organizationId: "org-1", machineId: "machine-1" };
const WS_1_REMOVED: WorkspaceRemoval = {
	workspaceId: "ws-1",
	organizationId: HOST.organizationId,
	kind: "removed",
};

function makeSnapshot(
	overrides: Partial<WorkspaceSnapshotPayload> & { id: string },
): WorkspaceSnapshotPayload {
	return {
		projectId: "project-1",
		name: overrides.id,
		branch: overrides.id,
		type: "worktree",
		worktreePath: `/tmp/${overrides.id}`,
		taskId: null,
		createdByUserId: null,
		createdAt: 1_700_000_000_000,
		updatedAt: 1_700_000_000_000,
		lastActivityAt: 1_700_000_050_000,
		archivedAt: null,
		archiveReason: null,
		tags: [],
		...overrides,
	};
}

describe("isEventBusReopen", () => {
	it("treats any open after the first as a reopen", () => {
		expect(isEventBusReopen(true, "open")).toBe(true);
	});

	it("does not treat the first open as a reopen", () => {
		expect(isEventBusReopen(false, "open")).toBe(false);
	});

	it("ignores transitions that do not land on open", () => {
		expect(isEventBusReopen(true, "reconnecting")).toBe(false);
		expect(isEventBusReopen(true, "closed")).toBe(false);
		expect(isEventBusReopen(true, "connecting")).toBe(false);
	});
});

describe("applyWorkspaceChangedEvent lastActivityAt", () => {
	it("carries the snapshot's lastActivityAt onto the cached row", () => {
		const rows = applyWorkspaceChangedEvent(
			undefined,
			{ eventType: "created", workspace: makeSnapshot({ id: "w1" }) },
			HOST,
			"w1",
			null,
		);
		expect(rows?.[0]?.lastActivityAt).toBe(1_700_000_050_000);
	});

	it("replaces a stale value on update", () => {
		const initial = applyWorkspaceChangedEvent(
			undefined,
			{ eventType: "created", workspace: makeSnapshot({ id: "w1" }) },
			HOST,
			"w1",
			null,
		);
		const updated = applyWorkspaceChangedEvent(
			initial,
			{
				eventType: "updated",
				workspace: makeSnapshot({
					id: "w1",
					lastActivityAt: 1_700_000_999_000,
				}),
			},
			HOST,
			"w1",
			null,
		);
		expect(updated?.[0]?.lastActivityAt).toBe(1_700_000_999_000);
	});

	it("normalizes an older host's event (no field) to null", () => {
		// Runtime shape from a host-service that predates the column.
		const legacy = makeSnapshot({ id: "w1" }) as unknown as Record<
			string,
			unknown
		>;
		delete legacy.lastActivityAt;
		const rows = applyWorkspaceChangedEvent(
			undefined,
			{
				eventType: "created",
				workspace: legacy as unknown as WorkspaceSnapshotPayload,
			},
			HOST,
			"w1",
			null,
		);
		expect(rows?.[0]?.lastActivityAt).toBeNull();
	});

	it("keeps the cached stamp when an older host's update omits the field", () => {
		const initial = applyWorkspaceChangedEvent(
			undefined,
			{ eventType: "created", workspace: makeSnapshot({ id: "w1" }) },
			HOST,
			"w1",
			null,
		);
		const legacy = makeSnapshot({ id: "w1" }) as unknown as Record<
			string,
			unknown
		>;
		delete legacy.lastActivityAt;
		const updated = applyWorkspaceChangedEvent(
			initial,
			{
				eventType: "updated",
				workspace: legacy as unknown as WorkspaceSnapshotPayload,
			},
			HOST,
			"w1",
			null,
		);
		expect(updated?.[0]?.lastActivityAt).toBe(1_700_000_050_000);
	});
});

describe("applyWorkspaceChangedEvent tags", () => {
	it("keeps only the viewer's own and creator-less tags", () => {
		const rows = applyWorkspaceChangedEvent(
			undefined,
			{
				eventType: "created",
				workspace: makeSnapshot({
					id: "w1",
					tags: ["legacy", "mine", "theirs"],
					tagAssignments: [
						{ tag: "theirs", createdByUserId: "user-b" },
						{ tag: "mine", createdByUserId: "user-a" },
						{ tag: "legacy", createdByUserId: null },
					],
				}),
			},
			HOST,
			"w1",
			"user-a",
		);
		expect(rows?.[0]?.tags).toEqual(["legacy", "mine"]);
	});

	it("shows nobody's tags while the session is unresolved", () => {
		const initial = applyWorkspaceChangedEvent(
			undefined,
			{
				eventType: "created",
				workspace: makeSnapshot({
					id: "w1",
					tags: ["theirs"],
					tagAssignments: [{ tag: "theirs", createdByUserId: "user-b" }],
				}),
			},
			HOST,
			"w1",
			null,
		);
		expect(initial?.[0]?.tags).toEqual([]);
		const cached = initial?.map((row) => ({ ...row, tags: ["cached"] }));
		const updated = applyWorkspaceChangedEvent(
			cached,
			{
				eventType: "updated",
				workspace: makeSnapshot({
					id: "w1",
					tags: ["theirs"],
					tagAssignments: [{ tag: "theirs", createdByUserId: "user-b" }],
				}),
			},
			HOST,
			"w1",
			null,
		);
		expect(updated?.[0]?.tags).toEqual(["cached"]);
	});

	it("falls back to the union from a host that predates tag creators", () => {
		const rows = applyWorkspaceChangedEvent(
			undefined,
			{
				eventType: "created",
				workspace: makeSnapshot({ id: "w1", tags: ["shared"] }),
			},
			HOST,
			"w1",
			"user-a",
		);
		expect(rows?.[0]?.tags).toEqual(["shared"]);
	});
});

describe("toHostWorkspaceItem", () => {
	const [row] =
		applyWorkspaceChangedEvent(
			undefined,
			{ eventType: "created", workspace: makeSnapshot({ id: "w1" }) },
			HOST,
			"w1",
			null,
		) ?? [];
	if (!row) throw new Error("expected a row");

	it("keeps a served lastActivityAt", () => {
		expect(toHostWorkspaceItem(row, true).lastActivityAt).toBe(
			1_700_000_050_000,
		);
	});

	it("normalizes a row cached before the column existed to null", () => {
		const { lastActivityAt: _omitted, ...cachedBeforeColumn } = row;
		expect(toHostWorkspaceItem(cachedBeforeColumn, true).lastActivityAt).toBe(
			null,
		);
	});

	it("is what mergeHostWorkspaces produces", () => {
		const { lastActivityAt: _omitted, ...cachedBeforeColumn } = row;
		const [item] = mergeHostWorkspaces({
			hostResults: [
				{
					target: { ...HOST, hostUrl: "http://localhost:1", isLocal: true },
					rows: [cachedBeforeColumn],
					reachable: false,
				},
			],
		});
		expect(item).toMatchObject({
			id: "w1",
			lastActivityAt: null,
			hostReachable: false,
		});
	});
});

describe("applyWorkspaceChangedEvent archivedAt", () => {
	const ARCHIVED_AT = 1_700_000_100_000;

	it("carries the snapshot's archive stamp onto the cached row", () => {
		const rows = applyWorkspaceChangedEvent(
			undefined,
			{
				eventType: "updated",
				workspace: makeSnapshot({
					id: "w1",
					archivedAt: ARCHIVED_AT,
					archiveReason: "user",
				}),
			},
			HOST,
			"w1",
			null,
		);
		expect(rows?.[0]?.archivedAt).toBe(ARCHIVED_AT);
		expect(rows?.[0]?.archiveReason).toBe("user");
	});

	it("clears the stamp when an unarchive broadcasts archivedAt: null", () => {
		// The `??` idiom used for older-host omissions would keep the row
		// archived forever here; null is a real value and must win.
		const archived = applyWorkspaceChangedEvent(
			undefined,
			{
				eventType: "updated",
				workspace: makeSnapshot({
					id: "w1",
					archivedAt: ARCHIVED_AT,
					archiveReason: "user",
				}),
			},
			HOST,
			"w1",
			null,
		);
		const restored = applyWorkspaceChangedEvent(
			archived,
			{
				eventType: "updated",
				workspace: makeSnapshot({
					id: "w1",
					archivedAt: null,
					archiveReason: null,
				}),
			},
			HOST,
			"w1",
			null,
		);
		expect(restored?.[0]?.archivedAt).toBeNull();
		expect(restored?.[0]?.archiveReason).toBeNull();
	});

	it("keeps the cached stamp when an older host's event omits the fields", () => {
		const archived = applyWorkspaceChangedEvent(
			undefined,
			{
				eventType: "updated",
				workspace: makeSnapshot({
					id: "w1",
					archivedAt: ARCHIVED_AT,
					archiveReason: "user",
				}),
			},
			HOST,
			"w1",
			null,
		);
		const {
			archivedAt: _omitted,
			archiveReason: _omittedReason,
			...legacySnapshot
		} = makeSnapshot({
			id: "w1",
		});
		const next = applyWorkspaceChangedEvent(
			archived,
			{
				eventType: "updated",
				workspace: legacySnapshot as WorkspaceSnapshotPayload,
			},
			HOST,
			"w1",
			null,
		);
		expect(next?.[0]?.archivedAt).toBe(ARCHIVED_AT);
		expect(next?.[0]?.archiveReason).toBe("user");
	});

	it("defaults a brand-new row without the fields to null", () => {
		const {
			archivedAt: _omitted,
			archiveReason: _omittedReason,
			...legacySnapshot
		} = makeSnapshot({
			id: "w1",
		});
		const rows = applyWorkspaceChangedEvent(
			undefined,
			{
				eventType: "created",
				workspace: legacySnapshot as WorkspaceSnapshotPayload,
			},
			HOST,
			"w1",
			null,
		);
		expect(rows?.[0]?.archivedAt).toBeNull();
		expect(rows?.[0]?.archiveReason).toBeNull();
	});
});

describe("splitArchivedWorkspaces", () => {
	function makeItem(
		id: string,
		archivedAt: number | null,
		archiveReason: HostWorkspaceItem["archiveReason"] = archivedAt == null
			? null
			: "user",
	): HostWorkspaceItem {
		return {
			id,
			organizationId: HOST.organizationId,
			projectId: "project-1",
			hostId: HOST.machineId,
			name: id,
			branch: id,
			type: "worktree",
			createdByUserId: null,
			taskId: null,
			createdAt: new Date(1_700_000_000_000),
			updatedAt: new Date(1_700_000_000_000),
			lastActivityAt: null,
			hostReachable: true,
			archivedAt,
			archiveReason,
		};
	}

	it("partitions by the user reason, preserving order within each side", () => {
		const { workspaces, archivedWorkspaces } = splitArchivedWorkspaces([
			makeItem("live-1", null),
			makeItem("archived-1", 10),
			makeItem("live-2", null),
			makeItem("archived-2", 20),
		]);
		expect(workspaces.map((w) => w.id)).toEqual(["live-1", "live-2"]);
		expect(archivedWorkspaces.map((w) => w.id)).toEqual([
			"archived-1",
			"archived-2",
		]);
	});

	it("keeps a tombstone on the live side: only the user reason is an archive", () => {
		// Tombstones only reach this list on `includeArchived`, where the
		// board expects them alongside live rows, never in the Archived view.
		const { workspaces, archivedWorkspaces } = splitArchivedWorkspaces([
			makeItem("deleted", 5, "deleted"),
			makeItem("merged", 6, "merged"),
			makeItem("user", 7),
		]);
		expect(workspaces.map((w) => w.id)).toEqual(["deleted", "merged"]);
		expect(archivedWorkspaces.map((w) => w.id)).toEqual(["user"]);
	});

	it("treats a zero timestamp as archived and null as live", () => {
		const { workspaces, archivedWorkspaces } = splitArchivedWorkspaces([
			makeItem("epoch", 0),
			makeItem("live", null),
		]);
		expect(archivedWorkspaces.map((w) => w.id)).toEqual(["epoch"]);
		expect(workspaces.map((w) => w.id)).toEqual(["live"]);
	});
});

describe("toHostWorkspaceItem archive stamp", () => {
	it("normalizes absent fields to null", () => {
		const item = toHostWorkspaceItem(
			{
				id: "w1",
				organizationId: HOST.organizationId,
				projectId: "project-1",
				hostId: HOST.machineId,
				name: "w1",
				branch: "w1",
				type: "worktree",
				createdByUserId: null,
				taskId: null,
				createdAt: new Date(0),
				updatedAt: new Date(0),
				worktreePath: "/tmp/w1",
				worktreeExists: true,
			},
			true,
		);
		expect(item.archivedAt).toBeNull();
		expect(item.archiveReason).toBeNull();
	});
});

describe("toRemovalTrackerTarget", () => {
	it("keys the same workspace id by organization and machine, not by host URL", () => {
		const removals: WorkspaceRemoval[] = [];
		const { timer, passGrace } = manualTimer();
		const tracker = createWorkspaceRemovalTracker({
			onRemoval: (removal) => removals.push(removal),
			timer,
		});
		const row = (id: string) => ({ id, archivedAt: null, archiveReason: null });
		const local = { ...HOST, hostUrl: "http://127.0.0.1:1", isLocal: true };
		const movedPort = { ...local, hostUrl: "http://127.0.0.1:2" };
		const otherOrg = { ...local, organizationId: "org-2" };
		try {
			tracker.applyAnswer(toRemovalTrackerTarget(local), [
				row("ws-1"),
				row("ws-2"),
			]);
			tracker.applyAnswer(toRemovalTrackerTarget(otherOrg), [
				row("ws-1"),
				row("ws-2"),
			]);
			tracker.applyAnswer(toRemovalTrackerTarget(movedPort), [row("ws-2")]);
			passGrace();
			expect(removals).toEqual([WS_1_REMOVED]);
			tracker.applyAnswer(toRemovalTrackerTarget(otherOrg), [
				row("ws-1"),
				row("ws-2"),
			]);
			passGrace();
			expect(removals).toHaveLength(1);
		} finally {
			tracker.dispose();
		}
	});
});

describe("createWorkspaceRemovalSubscriptions", () => {
	const liveRow = (id: string) => ({
		id,
		archivedAt: null,
		archiveReason: null,
	});
	const deleted = { eventType: "deleted" as const, workspace: null };

	function recordingTrackers() {
		const trackers: Array<{
			onRemoval: (removal: WorkspaceRemoval) => void;
			calls: string[];
			disposed: boolean;
		}> = [];
		const createTracker = (
			onRemoval: (removal: WorkspaceRemoval) => void,
		): WorkspaceRemovalTracker => {
			const tracker = { onRemoval, calls: [] as string[], disposed: false };
			trackers.push(tracker);
			return {
				applyAnswer: (_target, rows) =>
					tracker.calls.push(`answer ${rows.map((row) => row.id).join(",")}`),
				applyEvent: (_target, workspaceId, event) =>
					tracker.calls.push(`${event.eventType} ${workspaceId}`),
				applySnapshot: () => {},
				dispose: () => {
					tracker.disposed = true;
				},
			};
		};
		return { trackers, createTracker };
	}

	it("an instance that never subscribes does no tracking work", () => {
		const { trackers, createTracker } = recordingTrackers();
		const removals = createWorkspaceRemovalSubscriptions(createTracker);
		removals.applyAnswer(HOST, [liveRow("ws-1")]);
		removals.applyEvent(HOST, "ws-1", deleted);
		expect(trackers).toHaveLength(0);
	});

	it("the first subscribe creates the one tracker, which gets only later answers and events", () => {
		const { trackers, createTracker } = recordingTrackers();
		const removals = createWorkspaceRemovalSubscriptions(createTracker);
		removals.applyAnswer(HOST, [liveRow("ws-0")]);
		removals.subscribe(() => {});
		removals.subscribe(() => {});
		removals.applyAnswer(HOST, [liveRow("ws-1")]);
		removals.applyEvent(HOST, "ws-1", deleted);
		expect(trackers).toHaveLength(1);
		expect(trackers[0]?.calls).toEqual(["answer ws-1", "deleted ws-1"]);
	});

	it("sends each removal to every listener", () => {
		const { trackers, createTracker } = recordingTrackers();
		const removals = createWorkspaceRemovalSubscriptions(createTracker);
		const first: WorkspaceRemoval[] = [];
		const second: WorkspaceRemoval[] = [];
		removals.subscribe((removal) => first.push(removal));
		removals.subscribe((removal) => second.push(removal));
		const removal = WS_1_REMOVED;
		trackers[0]?.onRemoval(removal);
		expect(first).toEqual([removal]);
		expect(second).toEqual([removal]);
	});

	it("the last unsubscribe disposes the tracker, and a later subscribe creates a fresh one", () => {
		const { trackers, createTracker } = recordingTrackers();
		const removals = createWorkspaceRemovalSubscriptions(createTracker);
		const unsubscribeFirst = removals.subscribe(() => {});
		const unsubscribeSecond = removals.subscribe(() => {});
		unsubscribeFirst();
		expect(trackers[0]?.disposed).toBe(false);
		unsubscribeSecond();
		expect(trackers[0]?.disposed).toBe(true);
		removals.applyEvent(HOST, "ws-1", deleted);
		expect(trackers[0]?.calls).toEqual([]);

		removals.subscribe(() => {});
		removals.applyEvent(HOST, "ws-1", deleted);
		expect(trackers).toHaveLength(2);
		expect(trackers[1]?.calls).toEqual(["deleted ws-1"]);
	});

	it("a throwing listener is reported, the other listeners still get the removal, and the answer does not throw", () => {
		const errors: unknown[] = [];
		const { timer, passGrace } = manualTimer();
		const removals = createWorkspaceRemovalSubscriptions(
			(onRemoval) => createWorkspaceRemovalTracker({ onRemoval, timer }),
			(error) => errors.push(error),
		);
		const failure = new Error("listener failed");
		const received: WorkspaceRemoval[] = [];
		const unsubscribeThrowing = removals.subscribe(() => {
			throw failure;
		});
		const unsubscribeHealthy = removals.subscribe((removal) =>
			received.push(removal),
		);
		try {
			removals.applyAnswer(HOST, [liveRow("ws-1"), liveRow("ws-2")]);
			expect(() => removals.applyAnswer(HOST, [liveRow("ws-2")])).not.toThrow();
			expect(passGrace).not.toThrow();
			expect(received).toEqual([WS_1_REMOVED]);
			expect(errors).toEqual([failure]);
		} finally {
			unsubscribeThrowing();
			unsubscribeHealthy();
		}
	});
});

describe("createWorkspaceRemovalHub", () => {
	const liveRow = (id: string) => ({
		id,
		archivedAt: null,
		archiveReason: null,
	});
	const createHub = (timer: RemovalTrackerTimer) =>
		createWorkspaceRemovalHub((onRemoval) =>
			createWorkspaceRemovalTracker({ onRemoval, timer }),
		);

	it("an answer applied through a connection with no listener reaches the listener of another connection", () => {
		const { timer, passGrace } = manualTimer();
		const hub = createHub(timer);
		const provider = hub.connect();
		const scoped = hub.connect();
		const removals: WorkspaceRemoval[] = [];
		const unsubscribe = provider.subscribe((removal) => removals.push(removal));
		try {
			scoped.applyAnswer(HOST, [liveRow("ws-1"), liveRow("ws-2")]);
			scoped.applyAnswer(HOST, [liveRow("ws-2")]);
			passGrace();
			expect(removals).toEqual([WS_1_REMOVED]);
		} finally {
			unsubscribe();
		}
	});

	it("a snapshot applied through a connection with no listener lets a first archived event report archived", () => {
		const { timer, passGrace } = manualTimer();
		const hub = createHub(timer);
		const provider = hub.connect();
		const scoped = hub.connect();
		const removals: WorkspaceRemoval[] = [];
		const unsubscribe = provider.subscribe((removal) => removals.push(removal));
		try {
			scoped.applySnapshot(HOST, [liveRow("ws-1")]);
			scoped.applyEvent(HOST, "ws-1", {
				eventType: "updated",
				workspace: { archivedAt: 1_700_000_000_000, archiveReason: "user" },
			});
			passGrace();
			expect(removals).toEqual([{ ...WS_1_REMOVED, kind: "archived" }]);
		} finally {
			unsubscribe();
		}
	});

	it("keeps nothing from answers applied while no connection has a listener", () => {
		const { timer, passGrace } = manualTimer();
		const hub = createHub(timer);
		const provider = hub.connect();
		const scoped = hub.connect();
		scoped.applyAnswer(HOST, [liveRow("ws-1"), liveRow("ws-2")]);
		const removals: WorkspaceRemoval[] = [];
		const unsubscribe = provider.subscribe((removal) => removals.push(removal));
		try {
			scoped.applyAnswer(HOST, [liveRow("ws-2")]);
			passGrace();
			expect(removals).toEqual([]);
		} finally {
			unsubscribe();
		}
	});
});

describe("feedsRemovalTracker", () => {
	const cases: Array<[string, { isSandbox?: boolean }, boolean]> = [
		["a sandbox target", { isSandbox: true }, false],
		["a host target", { isSandbox: false }, true],
		["a host target without the sandbox flag", {}, true],
	];
	it.each(cases)("%s", (_name, target, expected) => {
		expect(feedsRemovalTracker(target)).toBe(expected);
	});
});
