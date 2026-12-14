import { expect, test } from "bun:test";
import {
	createWorkspaceStore,
	type Pane,
	type WorkspaceState,
} from "@superset/panes";
import {
	type ChatPaneData,
	type PaneViewerData,
	PENDING_CLOUD_LAUNCH_PANE_KIND,
} from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/types";
import type { AppCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider/collections";
import {
	attachCloudLaunch,
	type CloudLaunch,
	isCloudLaunchHeld,
	releaseCloudLaunch,
	seedPendingCloudLaunch,
	withPendingCloudLaunch,
} from "./pendingCloudLaunch";

type Row = {
	workspaceId: string;
	paneLayout: WorkspaceState<PaneViewerData>;
	rightPaneLayout?: WorkspaceState<PaneViewerData>;
};
const chat: CloudLaunch = {
	agent: "claude",
	surface: "chat",
	terminalId: "promised-terminal",
	sessionId: "promised-session",
};
const terminal: CloudLaunch = { ...chat, surface: "terminal" };

function collections() {
	const rows = new Map<string, Row>();
	const result = {
		workspaceLocalState: {
			state: rows,
			get: (id: string) => rows.get(id),
			has: (id: string) => rows.has(id),
			insert: (row: Row) => rows.set(row.workspaceId, structuredClone(row)),
			update: (id: string, update: (row: Row) => void) => {
				const row = rows.get(id);
				if (!row) throw new Error("missing row");
				const next = structuredClone(row);
				update(next);
				rows.set(id, next);
			},
		},
		sidebarSections: { state: new Map() },
	} as unknown as AppCollections;
	return { collections: result, rows };
}

function onlyPane(
	layout: WorkspaceState<PaneViewerData> | null | undefined,
): Pane<PaneViewerData> | undefined {
	return Object.values(layout?.tabs[0]?.panes ?? {})[0];
}

test("a chat create opens the real chat pane on its own session id, once", () => {
	const state = collections();
	const seed = () =>
		seedPendingCloudLaunch({
			collections: state.collections,
			workspaceId: "new-cloud",
			launch: chat,
			prompt: "fix the login bug",
			modelId: "chosen-model",
			effortId: "high",
			modeId: "plan",
		});
	seed();
	seed();
	const layout = state.rows.get("new-cloud")?.paneLayout;
	expect(layout?.tabs).toHaveLength(1);
	const pane = onlyPane(layout);
	expect(pane?.kind).toBe("chat-v3");
	expect(pane?.data).toEqual({
		terminalId: "promised-terminal",
		sessionId: "promised-session",
		launchSessionId: "promised-session",
		agent: { id: "claude" },
		launchPrompt: "fix the login bug",
		chatModelId: "chosen-model",
		chatEffortId: "high",
		chatModeId: "plan",
	} satisfies ChatPaneData);
});

test("a terminal launch opens a waiting pane named for its agent", () => {
	const pane = onlyPane(withPendingCloudLaunch(layoutWith([]), terminal));
	expect(pane?.kind).toBe(PENDING_CLOUD_LAUNCH_PANE_KIND);
	expect(pane?.titleOverride).toBe("Claude");
	expect(pane?.data).toMatchObject({
		agentId: "claude",
		terminalId: "promised-terminal",
	});
});

test("a launch without the ids its pane needs opens nothing", () => {
	const state = collections();
	for (const [id, descriptor] of [
		["no-terminal-id", { ...chat, terminalId: null }],
		["host-reported-chat", { ...chat, sessionId: undefined }],
	] as const) {
		seedPendingCloudLaunch({
			collections: state.collections,
			workspaceId: id,
			launch: descriptor,
		});
	}
	expect(state.rows.size).toBe(0);
});

type SeedPane = { kind: string; data: PaneViewerData };

function layoutWith(panes: SeedPane[]): WorkspaceState<PaneViewerData> {
	const store = createWorkspaceStore<PaneViewerData>();
	for (const pane of panes) store.getState().addTab({ panes: [pane] });
	const { version, tabs, activeTabId } = store.getState();
	return { version, tabs, activeTabId };
}

test("an existing layout keeps its tabs and gets the launch's pane beside them", () => {
	const existing = layoutWith([
		{ kind: "terminal", data: { terminalId: "start-hook" } },
	]);
	const next = withPendingCloudLaunch(existing, chat);
	expect(next?.tabs).toHaveLength(2);
	expect(next?.tabs[0]).toEqual(existing.tabs[0]);
});

test("a pane in either pane area claiming the launch's terminal or session leaves the layout alone", () => {
	for (const pane of [
		{ kind: "terminal", data: { terminalId: "promised-terminal" } },
		{
			kind: "chat-v3",
			data: { terminalId: "elsewhere", sessionId: "promised-session" },
		},
	] as SeedPane[]) {
		const claimed = layoutWith([pane]);
		expect(withPendingCloudLaunch(claimed, chat)).toBeNull();
		expect(
			withPendingCloudLaunch(layoutWith([]), chat, {}, [claimed]),
		).toBeNull();
		const state = collections();
		const center = layoutWith([]);
		state.rows.set("moved", {
			workspaceId: "moved",
			paneLayout: center,
			rightPaneLayout: claimed,
		});
		seedPendingCloudLaunch({
			collections: state.collections,
			workspaceId: "moved",
			launch: chat,
		});
		expect(state.rows.get("moved")?.paneLayout).toEqual(center);
	}
});

test("a pane holds only while it shows the chat its create launched, so a pane that starts another chat never holds", () => {
	const data = { terminalId: "t", launchSessionId: "launched" };
	expect(isCloudLaunchHeld({ ...data, sessionId: "launched" })).toBe(true);
	expect(isCloudLaunchHeld({ ...data, sessionId: "started-by-pane" })).toBe(
		false,
	);
	expect(
		isCloudLaunchHeld({ terminalId: "t", sessionId: "s", launchPrompt: "old" }),
	).toBe(false);
});

test("a launch that fell back to a terminal turns its pane, waiting or chat, into that terminal", () => {
	for (const launch of [terminal, chat]) {
		const layout = withPendingCloudLaunch(layoutWith([]), launch);
		const seeded = onlyPane(layout);
		if (!layout || !seeded) throw new Error("missing launch pane");
		const pane = onlyPane(
			attachCloudLaunch(layout, seeded.id, "promised-terminal"),
		);
		expect(pane?.kind).toBe("terminal");
		expect(pane?.titleOverride).toBeUndefined();
		expect(pane?.data).toEqual({ terminalId: "promised-terminal" });
	}
});

test("a held chat released from a terminal launch keeps its queue and draft on a new chat", () => {
	const released = releaseCloudLaunch({
		terminalId: "promised-terminal",
		sessionId: "launched",
		launchSessionId: "launched",
		launchPrompt: "ran in the terminal",
		queuedPrompts: [[{ type: "text", text: "typed under the cover" }]],
	});
	expect(released).toEqual({
		terminalId: expect.not.stringMatching(/^promised-terminal$/),
		draftId: "promised-terminal",
		sessionId: null,
		queuedPrompts: [[{ type: "text", text: "typed under the cover" }]],
	});
});

test("a waiting pane whose launch became a chat turns into that chat, with no waiting title", () => {
	const layout = withPendingCloudLaunch(layoutWith([]), terminal);
	const seeded = onlyPane(layout);
	if (!layout || !seeded) throw new Error("missing launch pane");
	const pane = onlyPane(
		attachCloudLaunch(layout, seeded.id, "promised-terminal", {
			sessionId: "box-chat",
			agentId: "claude",
		}),
	);
	expect(pane?.kind).toBe("chat-v3");
	expect(pane?.titleOverride).toBeUndefined();
	expect(pane?.data).toEqual({
		terminalId: "promised-terminal",
		sessionId: "box-chat",
		agent: { id: "claude" },
	});
});

const RENDERER_ROOT = `${import.meta.dir}/../../..`;

test("only the pending-launch store builds the waiting pane", async () => {
	const builders: string[] = [];
	for await (const path of new Bun.Glob("**/*.{ts,tsx}").scan(RENDERER_ROOT)) {
		if (/\.test\.tsx?$/.test(path)) continue;
		const source = await Bun.file(`${RENDERER_ROOT}/${path}`).text();
		if (/kind:\s*PENDING_CLOUD_LAUNCH_PANE_KIND\b/.test(source))
			builders.push(path);
	}
	expect(builders).toEqual([
		"stores/workspace-creates/pendingCloudLaunch/pendingCloudLaunch.ts",
	]);
});
