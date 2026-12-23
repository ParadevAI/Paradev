import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
	createWorkspaceRemovalTracker,
	type RemovalTrackerTimer,
	WORKSPACE_REMOVAL_GRACE_MS,
} from "renderer/hooks/host-workspaces/useHostWorkspaces/utils/workspaceRemovalTracker";
import { BrowserRuntimeRegistryImpl } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components/BrowserPane/browserRuntimeRegistry";
import type { PaneLifecycleRow } from "renderer/routes/_authenticated/components/utils/paneLifecycleRows";
import { cleanupRemovedWorkspace } from "./cleanupRemovedWorkspace";

const unregistered: string[] = [];
const ok = async () => ({ success: true });
const noSubscription = { subscribe: () => ({ unsubscribe: () => {} }) };
const registry = new BrowserRuntimeRegistryImpl({
	browser: {
		register: { mutate: ok },
		unregister: {
			mutate: async ({ paneId }: { paneId: string }) => {
				unregistered.push(paneId);
				return { success: true };
			},
		},
		createView: { mutate: async () => ({ webContentsId: 1 }) },
		placeView: { mutate: ok },
		captureView: { mutate: async () => ({ dataUrl: null }) },
		getViewState: { query: async () => null },
		onViewEvent: noSubscription,
		onAgentActivePanes: noSubscription,
		onAgentUse: noSubscription,
		getUnloadInfo: {
			query: async () => ({ totalMemoryKb: 16 * 1024 * 1024, panes: {} }),
		},
	},
	browserHistory: { upsert: { mutate: ok } },
} as unknown as ConstructorParameters<typeof BrowserRuntimeRegistryImpl>[0]);

const HOST = { organizationId: "org-1", machineId: "machine-1" };
const OTHER_ORG_HOST = { organizationId: "org-2", machineId: "machine-1" };

function rowWithTerminals(
	workspaceId: string,
	terminalIds: string[],
): PaneLifecycleRow {
	const panes: Record<string, unknown> = {
		p1: { id: "p1", kind: "browser", data: { url: "https://example.com" } },
	};
	for (const terminalId of terminalIds) {
		panes[`pane-${terminalId}`] = {
			id: `pane-${terminalId}`,
			kind: "terminal",
			data: { terminalId },
		};
	}
	return {
		workspaceId,
		paneLayout: {
			tabs: [
				{ id: "tab", title: "Tab", panes, layout: null, activePaneId: null },
			],
			activeTabId: "tab",
		},
	};
}

function setup() {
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
	const rowA = rowWithTerminals("ws-a", ["term-1", "term-2"]);
	const rowABefore = structuredClone(rowA);
	const rowsByOrganization = new Map([
		[HOST.organizationId, new Map([["ws-a", rowA]])],
		[
			OTHER_ORG_HOST.organizationId,
			new Map([["ws-a", rowWithTerminals("ws-a", ["term-other-org"])]]),
		],
	]);
	const released: string[] = [];
	const logged: unknown[] = [];
	const tracker = createWorkspaceRemovalTracker({
		timer,
		graceMs: WORKSPACE_REMOVAL_GRACE_MS,
		onRemoval: (removal) =>
			cleanupRemovedWorkspace(removal, {
				browserRegistry: registry,
				releaseTerminal: (terminalId) => released.push(terminalId),
				getRow: (organizationId, workspaceId) =>
					rowsByOrganization.get(organizationId)?.get(workspaceId),
				log: (_message, details) => logged.push(details),
			}),
	});
	return { tracker, passGrace, released, logged, rowA, rowABefore };
}

const live = (id: string) => ({ id, archivedAt: null, archiveReason: null });

beforeEach(() => {
	// p1 is in ws-a's layout, p3 in no layout.
	registry.openBackground("p1", "https://example.com", "ws-a", () => {});
	registry.openBackground("p3", "https://example.com", "ws-a", () => {});
	registry.openBackground("p2", "https://example.com", "ws-b", () => {});
	unregistered.length = 0;
});

afterEach(() => {
	registry.destroyWorkspace("ws-a");
	registry.destroyWorkspace("ws-b");
});

describe("cleanupRemovedWorkspace", () => {
	test("a host deleted event destroys every browser runtime of the workspace and releases its terminals after the grace window", () => {
		const { tracker, passGrace, released, rowA, rowABefore } = setup();
		tracker.applyEvent(HOST, "ws-a", { eventType: "deleted", workspace: null });
		expect(unregistered).toEqual([]);
		passGrace();
		expect(unregistered.sort()).toEqual(["p1", "p3"]);
		expect(released.sort()).toEqual(["term-1", "term-2"]);
		expect(rowA).toEqual(rowABefore);
	});

	test("an answer that no longer lists the workspace destroys its browser runtimes and releases its terminals after the grace window", () => {
		const { tracker, passGrace, released, rowA, rowABefore } = setup();
		tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b")]);
		tracker.applyAnswer(HOST, [live("ws-b")]);
		expect(unregistered).toEqual([]);
		expect(released).toEqual([]);
		passGrace();
		expect(unregistered.sort()).toEqual(["p1", "p3"]);
		expect(released.sort()).toEqual(["term-1", "term-2"]);
		expect(rowA).toEqual(rowABefore);
	});

	test("a user archive destroys the browser runtimes and releases no terminal", () => {
		const { tracker, passGrace, released, rowA, rowABefore } = setup();
		tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b")]);
		tracker.applyEvent(HOST, "ws-a", {
			eventType: "updated",
			workspace: { archivedAt: 1_700_000_000_000, archiveReason: "user" },
		});
		passGrace();
		expect(unregistered.sort()).toEqual(["p1", "p3"]);
		expect(released).toEqual([]);
		expect(rowA).toEqual(rowABefore);
	});

	test("logs each removal once with the workspace, kind and destroyed-pane count", () => {
		const { tracker, passGrace, logged } = setup();
		tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b")]);
		tracker.applyEvent(HOST, "ws-a", {
			eventType: "updated",
			workspace: { archivedAt: 1_700_000_000_000, archiveReason: "user" },
		});
		passGrace();
		tracker.applyAnswer(HOST, [live("ws-a")]);
		passGrace();
		expect(logged).toEqual([
			{
				workspaceId: "ws-a",
				organizationId: HOST.organizationId,
				kind: "archived",
				destroyedPanes: 2,
			},
			{
				workspaceId: "ws-b",
				organizationId: HOST.organizationId,
				kind: "removed",
				destroyedPanes: 1,
			},
		]);
	});

	test("a removal from an organization that is no longer active releases the terminals of that organization's row", () => {
		const { tracker, passGrace, released } = setup();
		tracker.applyEvent(OTHER_ORG_HOST, "ws-a", {
			eventType: "deleted",
			workspace: null,
		});
		passGrace();
		expect(released).toEqual(["term-other-org"]);
	});

	test("a removed workspace with no local row releases no terminal", () => {
		const { tracker, passGrace, released } = setup();
		tracker.applyAnswer(HOST, [live("ws-a"), live("ws-b")]);
		tracker.applyAnswer(HOST, [live("ws-a")]);
		passGrace();
		expect(unregistered).toEqual(["p2"]);
		expect(released).toEqual([]);
	});
});
