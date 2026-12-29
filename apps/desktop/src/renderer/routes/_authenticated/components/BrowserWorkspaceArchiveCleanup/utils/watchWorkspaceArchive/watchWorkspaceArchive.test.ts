import { describe, expect, it, mock, spyOn } from "bun:test";
import type {
	HostConnectionState,
	HostConnectionStatus,
} from "@superset/workspace-client";
import {
	type ArchiveState,
	WORKSPACE_ARCHIVE_GRACE_MS,
	watchWorkspaceArchive,
} from "./watchWorkspaceArchive";

const ARCHIVED_AT = 1_000_000;
const USER_ARCHIVED: ArchiveState = {
	archivedAt: ARCHIVED_AT,
	archiveReason: "user",
};
const NOT_ARCHIVED: ArchiveState = { archivedAt: null, archiveReason: null };

function setup({ connected = true } = {}) {
	let workspaceListener: ((workspace: ArchiveState | null) => void) | null =
		null;
	const statusListeners = new Set<(status: HostConnectionStatus) => void>();
	let state: HostConnectionState = connected ? "open" : "reconnecting";
	let time = ARCHIVED_AT;
	const timers = new Map<number, { at: number; callback: () => void }>();
	let nextTimer = 0;
	const reads: Array<{
		resolve: (workspace: ArchiveState) => void;
		reject: (error: Error) => void;
	}> = [];
	const destroy = mock(() => {});

	const stop = watchWorkspaceArchive({
		onWorkspaceChanged: (listener) => {
			workspaceListener = listener;
			return () => {
				workspaceListener = null;
			};
		},
		connection: {
			getConnectionStatus: () => ({ state, since: 0, probe: null }),
			subscribeConnectionStatus: (listener) => {
				statusListeners.add(listener);
				return () => statusListeners.delete(listener);
			},
		},
		readWorkspace: () =>
			new Promise((resolve, reject) => reads.push({ resolve, reject })),
		destroy,
		now: () => time,
		setTimer: (callback, delayMs) => {
			const id = ++nextTimer;
			timers.set(id, { at: time + delayMs, callback });
			return () => timers.delete(id);
		},
	});

	return {
		destroy,
		reads,
		stop,
		timers,
		statusListeners,
		emit: (workspace: ArchiveState | null) => workspaceListener?.(workspace),
		isSubscribed: () => workspaceListener !== null,
		setConnection: (next: HostConnectionState) => {
			state = next;
			for (const listener of statusListeners) {
				listener({ state: next, since: time, probe: null });
			}
		},
		advance: (ms: number) => {
			time += ms;
			for (const [id, timer] of [...timers]) {
				if (timer.at > time) continue;
				timers.delete(id);
				timer.callback();
			}
		},
	};
}

const settleReads = () => new Promise((resolve) => setImmediate(resolve));

describe("watchWorkspaceArchive", () => {
	it("destroys a user-archived workspace when the grace ends", () => {
		const watch = setup();
		watch.emit(USER_ARCHIVED);

		watch.advance(WORKSPACE_ARCHIVE_GRACE_MS - 1);
		expect(watch.destroy).not.toHaveBeenCalled();

		watch.advance(1);
		expect(watch.destroy).toHaveBeenCalledTimes(1);
	});

	it("destroys at once when the grace already ended", () => {
		const watch = setup();
		watch.advance(WORKSPACE_ARCHIVE_GRACE_MS);
		watch.emit(USER_ARCHIVED);

		expect(watch.destroy).toHaveBeenCalledTimes(1);
	});

	it("cancels the pending destroy on an unarchive or a delete", () => {
		for (const workspace of [NOT_ARCHIVED, null]) {
			const watch = setup();
			watch.emit(USER_ARCHIVED);
			expect(watch.timers.size).toBe(1);

			watch.advance(WORKSPACE_ARCHIVE_GRACE_MS / 2);
			watch.emit(workspace);
			watch.advance(WORKSPACE_ARCHIVE_GRACE_MS);

			expect(watch.destroy).not.toHaveBeenCalled();
			expect(watch.timers.size).toBe(0);
		}
	});

	it("leaves a workspace archived as merged or deleted alone", () => {
		for (const archiveReason of ["merged", "deleted"] as const) {
			const watch = setup();
			watch.emit({ archivedAt: ARCHIVED_AT, archiveReason });
			watch.advance(WORKSPACE_ARCHIVE_GRACE_MS * 2);

			expect(watch.destroy).not.toHaveBeenCalled();
			expect(watch.timers.size).toBe(0);
		}
	});

	it("stops listening and clears the pending destroy when stopped", () => {
		const watch = setup();
		watch.emit(USER_ARCHIVED);
		expect(watch.timers.size).toBe(1);

		watch.stop();
		watch.advance(WORKSPACE_ARCHIVE_GRACE_MS);

		expect(watch.destroy).not.toHaveBeenCalled();
		expect(watch.timers.size).toBe(0);
		expect(watch.isSubscribed()).toBe(false);
		expect(watch.statusListeners.size).toBe(0);
	});

	it("reads the archive state after the socket reopens", async () => {
		const watch = setup({ connected: false });
		watch.setConnection("open");
		expect(watch.reads).toHaveLength(1);

		watch.reads[0]?.resolve(USER_ARCHIVED);
		await settleReads();
		watch.advance(WORKSPACE_ARCHIVE_GRACE_MS);

		expect(watch.destroy).toHaveBeenCalledTimes(1);
	});

	it("keeps the pending destroy when the read fails or finds no workspace", async () => {
		const watch = setup();
		watch.emit(USER_ARCHIVED);
		watch.setConnection("reconnecting");
		watch.setConnection("open");

		watch.reads[0]?.reject(new Error("Workspace not found"));
		await settleReads();
		expect(watch.destroy).not.toHaveBeenCalled();
		expect(watch.timers.size).toBe(1);
	});

	it("reports a failed read after the socket reopens", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		try {
			const watch = setup({ connected: false });
			watch.setConnection("open");
			const error = new Error("Workspace not found");

			watch.reads[0]?.reject(error);
			await settleReads();

			expect(warn).toHaveBeenCalledTimes(1);
			expect(warn.mock.calls[0]).toContain(error);
		} finally {
			warn.mockRestore();
		}
	});

	it("lets an event that arrives during the read win over the read", async () => {
		const watch = setup({ connected: false });
		watch.setConnection("open");
		watch.emit(NOT_ARCHIVED);

		watch.reads[0]?.resolve(USER_ARCHIVED);
		await settleReads();
		watch.advance(WORKSPACE_ARCHIVE_GRACE_MS);

		expect(watch.destroy).not.toHaveBeenCalled();
	});

	it("applies only the newest read after the socket reopens twice", async () => {
		const watch = setup({ connected: false });
		watch.setConnection("open");
		watch.setConnection("reconnecting");
		watch.setConnection("open");
		expect(watch.reads).toHaveLength(2);

		watch.reads[1]?.resolve(NOT_ARCHIVED);
		watch.reads[0]?.resolve(USER_ARCHIVED);
		await settleReads();
		watch.advance(WORKSPACE_ARCHIVE_GRACE_MS);

		expect(watch.destroy).not.toHaveBeenCalled();
	});
});
