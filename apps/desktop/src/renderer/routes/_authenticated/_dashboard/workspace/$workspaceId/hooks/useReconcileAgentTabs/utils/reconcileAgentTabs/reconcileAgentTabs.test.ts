import { describe, expect, it } from "bun:test";
import {
	type CreatePaneInput,
	createWorkspaceStore,
	type WorkspaceState,
} from "@superset/panes";
import { WORKSPACE_SETUP_TERMINAL_TITLE } from "@superset/shared/project-config";
import {
	type ChatPaneData,
	type PaneViewerData,
	PENDING_CLOUD_LAUNCH_PANE_KIND,
} from "../../../../types";
import type { ListedChatSession } from "../chatConversations";
import {
	type ReconcileAgentTabsInput,
	reconcileAgentTabs,
} from "./reconcileAgentTabs";

type Layout = WorkspaceState<PaneViewerData>;

const chat = (
	sessionId: string,
	overrides: Partial<ListedChatSession> = {},
): ListedChatSession => ({
	sessionId,
	harness: "claude-acp",
	harnessSessionId: `native-${sessionId}`,
	title: `Chat ${sessionId}`,
	updatedAt: 100,
	live: true,
	terminalId: `terminal-${sessionId}`,
	closedAt: null,
	closedByUser: false,
	...overrides,
});

const chatPane = (
	terminalId: string,
	sessionId: string | null,
): CreatePaneInput<PaneViewerData> => ({
	kind: "chat-v3",
	data: { terminalId, sessionId, agent: { id: "claude" } } as ChatPaneData,
});
const terminalPane = (terminalId: string): CreatePaneInput<PaneViewerData> => ({
	kind: "terminal",
	data: { terminalId },
});
const pendingPane = (terminalId: string): CreatePaneInput<PaneViewerData> => ({
	kind: PENDING_CLOUD_LAUNCH_PANE_KIND,
	data: { draftId: "draft", agentId: "claude", terminalId },
});
const filePane: CreatePaneInput<PaneViewerData> = {
	kind: "file",
	data: { filePath: "README.md", mode: "editor" },
};

function layout(
	...tabs: [
		CreatePaneInput<PaneViewerData>,
		...CreatePaneInput<PaneViewerData>[],
	][]
): Layout {
	const store = createWorkspaceStore<PaneViewerData>();
	for (const panes of tabs) store.getState().addTab({ panes });
	const { version, tabs: built, activeTabId } = store.getState();
	return { version, tabs: built, activeTabId };
}

const noHiding = {
	isChatClosedHere: () => false,
	isChatTerminalHidden: () => false,
	isTerminalHidden: () => false,
	isChatReopenedHere: () => false,
};

function reconcile(overrides: Partial<ReconcileAgentTabsInput> = {}) {
	return reconcileAgentTabs({
		main: layout(),
		linked: [],
		presetFor: (harness) => (harness === "claude-acp" ? "claude" : null),
		hiding: noHiding,
		openedEmpty: false,
		...overrides,
	});
}

const shown = (state: Layout) =>
	state.tabs.flatMap((tab) =>
		Object.values(tab.panes).map((pane) => {
			const data = pane.data as Partial<ChatPaneData>;
			return pane.kind === "chat-v3"
				? `chat:${data.sessionId}@${data.terminalId}`
				: `${pane.kind}:${data.terminalId ?? ""}`;
		}),
	);

const selectedTab = (state: Layout): Layout => ({
	...state,
	tabs: state.tabs.filter((tab) => tab.id === state.activeTabId),
});

describe("reconcileAgentTabs", () => {
	it("gives every open chat and terminal a tab, oldest first", () => {
		const result = reconcile({
			chats: [chat("new", { updatedAt: 300 }), chat("old", { updatedAt: 100 })],
			terminals: [{ terminalId: "shell", createdAt: 200 }],
		});
		expect(shown(result.main)).toEqual([
			"chat:old@terminal-old",
			"terminal:shell",
			"chat:new@terminal-new",
		]);
	});

	it("opens a finished chat, and one with no terminal under its session id", () => {
		const result = reconcile({
			chats: [
				chat("finished", { live: false, terminalId: null }),
				chat("mobile", { terminalId: null, updatedAt: 200 }),
			],
		});
		expect(shown(result.main)).toEqual([
			"chat:finished@finished",
			"chat:mobile@mobile",
		]);
	});

	it("follows a phone retry in the same tab when the chat has no terminal", () => {
		const main = layout([chatPane("failed", "failed")]);
		const chats = [
			chat("failed", { terminalId: null, live: false, closedAt: 210 }),
			chat("retry", {
				terminalId: "failed",
				harnessSessionId: "native-failed",
				updatedAt: 200,
			}),
		];
		const result = reconcile({
			main,
			chats,
			hiding: { ...noHiding, isChatReopenedHere: (id) => id === "failed" },
		});
		expect(shown(result.main)).toEqual(["chat:retry@failed"]);
		expect(result.main.activeTabId).toBe(main.activeTabId);
		expect(reconcile({ main: result.main, chats }).changed).toBe(false);
	});

	it("updates a linked pane on the same launch without taking focus or losing a draft", () => {
		const main = layout([filePane]);
		const linked = layout(
			[
				{
					kind: "chat-v3",
					data: {
						terminalId: "launch",
						sessionId: "failed",
						draftId: "writing",
						agent: { id: "claude" },
					},
				},
			],
			[filePane],
		);
		const result = reconcile({
			main,
			linked: [linked],
			chats: [
				chat("failed", {
					terminalId: null,
					launchTerminalId: "launch",
					live: false,
					closedAt: 300,
					harnessSessionId: null,
				}),
				chat("retry", { terminalId: "launch" }),
			],
		});
		expect(result.main).toBe(main);
		expect(result.linked[0]?.activeTabId).toBe(linked.activeTabId);
		expect(shown(result.linked[0] as Layout)).toEqual([
			"chat:retry@launch",
			"file:",
		]);
		expect(
			Object.values(result.linked[0]?.tabs[0]?.panes ?? {})[0]?.data,
		).toMatchObject({
			draftId: "writing",
			agent: { id: "claude", sessionId: "native-retry" },
		});
	});

	it("does not follow a staged retry until the host retires the original chat", () => {
		const main = layout([chatPane("launch", "original")]);
		const result = reconcile({
			main,
			chats: [
				chat("original", { terminalId: "launch" }),
				chat("starting", { terminalId: "launch", updatedAt: 200 }),
			],
		});
		expect(result.changed).toBe(false);
	});

	it("does not guess between multiple open chats with the same native id", () => {
		const main = layout([chatPane("old", "old")]);
		const native = { terminalId: null, harnessSessionId: "shared" };
		const result = reconcile({
			main,
			chats: [
				chat("old", { ...native, live: false, closedAt: 100 }),
				chat("one", native),
				chat("two", native),
			],
		});
		expect(shown(result.main)).toEqual([
			"chat:old@old",
			"chat:one@one",
			"chat:two@two",
		]);
	});

	it("gives a conversation one tab however many sessions its terminal ran", () => {
		const result = reconcile({
			chats: [
				chat("rewound-from", {
					live: false,
					launchTerminalId: "t",
					terminalId: null,
					updatedAt: 100,
				}),
				chat("rewound-to", { terminalId: "t", updatedAt: 200 }),
				chat("restarted", {
					live: false,
					terminalId: null,
					launchTerminalId: "t",
					updatedAt: 50,
				}),
			],
		});
		expect(shown(result.main)).toEqual(["chat:rewound-to@t"]);
	});

	it("opens a stopped conversation on the terminal it launched under", () => {
		const result = reconcile({
			chats: [
				chat("stopped", {
					live: false,
					terminalId: null,
					launchTerminalId: "launch",
				}),
			],
		});
		expect(shown(result.main)).toEqual(["chat:stopped@launch"]);
	});

	it("leaves closed, unsupported and hidden conversations alone", () => {
		const result = reconcile({
			chats: [
				chat("closed-by-host", { live: false, closedAt: 5 }),
				chat("closed-by-user", { live: false, closedByUser: true }),
				chat("unknown", { harness: "unknown" }),
				chat("closed-here"),
				chat("ignored"),
			],
			terminals: [{ terminalId: "backgrounded" }],
			hiding: {
				...noHiding,
				isChatClosedHere: (id) => id === "closed-here",
				isChatTerminalHidden: (id) => id === "terminal-ignored",
				isTerminalHidden: (id) => id === "backgrounded",
			},
		});
		expect(result.changed).toBe(false);
	});

	it("counts every agent pane in every area as showing its conversation", () => {
		const main = layout(
			[chatPane("other-terminal", "by-session")],
			[chatPane("terminal-creating", null)],
			[pendingPane("terminal-pending")],
		);
		const right = layout([chatPane("terminal-right", "right")]);
		const result = reconcile({
			main,
			linked: [right],
			chats: [
				chat("by-session"),
				chat("creating"),
				chat("pending-finished", {
					live: false,
					terminalId: null,
					launchTerminalId: "terminal-pending",
				}),
				chat("right"),
			],
			terminals: [{ terminalId: "terminal-right" }],
		});
		expect(result.changed).toBe(false);
	});

	it("does not open a second tab for a terminal a chat pane shows", () => {
		const result = reconcile({
			main: layout([chatPane("shared", "s")]),
			terminals: [{ terminalId: "shared" }],
		});
		expect(result.changed).toBe(false);
	});

	it("removes a chat the user closed elsewhere unless it was reopened here", () => {
		const main = layout(
			[chatPane("a", "closed")],
			[chatPane("b", "reopened")],
			[chatPane("c", "stopped")],
			[filePane],
		);
		const result = reconcile({
			main,
			chats: [
				chat("closed", { live: false, closedByUser: true }),
				chat("reopened", { live: false, closedByUser: true }),
				chat("stopped", { live: false, closedAt: 5 }),
			],
			hiding: { ...noHiding, isChatReopenedHere: (id) => id === "reopened" },
		});
		expect(shown(result.main)).toEqual([
			"chat:reopened@b",
			"chat:stopped@c",
			"file:",
		]);
	});

	it("removes stored cloud chats the box no longer has open", () => {
		const result = reconcile({
			main: layout([chatPane("x", "kept")], [chatPane("y", "gone")]),
			chats: [chat("kept"), chat("gone", { live: false, closedAt: 5 })],
			shownFromStoredChats: new Set(["kept", "gone"]),
		});
		expect(shown(result.main)).toEqual(["chat:kept@x"]);
	});

	it("collapses two panes on one conversation to the first, across areas", () => {
		const main = layout(
			[chatPane("t1", "same")],
			[terminalPane("shell")],
			[chatPane("t2", "same")],
		);
		const right = layout([terminalPane("shell")]);
		const result = reconcile({ main, linked: [right] });
		expect(shown(result.main)).toEqual(["chat:same@t1", "terminal:shell"]);
		expect(result.linked[0]?.tabs).toHaveLength(0);
	});

	it("keeps the pane in the older tab when a newer one duplicates it", () => {
		const right = layout([terminalPane("resumed")]);
		const main = layout([filePane], [terminalPane("resumed")]);
		const older = (state: Layout): Layout => ({
			...state,
			tabs: state.tabs.map((tab) => ({ ...tab, createdAt: 1 })),
		});
		const result = reconcile({ main, linked: [older(right)] });
		expect(shown(result.main)).toEqual(["file:"]);
		expect(shown(result.linked[0] as Layout)).toEqual(["terminal:resumed"]);
	});

	it("keeps the user's selected tab", () => {
		const main = layout([filePane], [terminalPane("mine")]);
		const selected = main.tabs[0]?.id;
		const result = reconcile({
			main: { ...main, activeTabId: selected ?? null },
			chats: [chat("new")],
		});
		expect(result.main.activeTabId).toBe(selected ?? null);
	});

	it("opens an empty workspace, or one with only setup terminals, on its newest chat", () => {
		for (const main of [layout(), layout([terminalPane("setup")])]) {
			const result = reconcile({
				main,
				openedEmpty: true,
				chats: [
					chat("old", { updatedAt: 1 }),
					chat("newest", { updatedAt: 9 }),
				],
				terminals: [{ terminalId: "late", createdAt: 20 }],
			});
			const active = result.main.tabs.find(
				(tab) => tab.id === result.main.activeTabId,
			);
			expect(shown({ ...result.main, tabs: active ? [active] : [] })).toEqual([
				"chat:newest@terminal-newest",
			]);
		}
	});

	it("selects the oldest new tab when nothing was selected", () => {
		const result = reconcile({
			terminals: [
				{ terminalId: "setup", createdAt: 2 },
				{ terminalId: "agent", createdAt: 1 },
			],
		});
		const active = result.main.tabs.find(
			(tab) => tab.id === result.main.activeTabId,
		);
		expect(active && shown({ ...result.main, tabs: [active] })).toEqual([
			"terminal:agent",
		]);
	});

	it("opens a new workspace on the agent started after its setup script", () => {
		const result = reconcile({
			openedEmpty: true,
			terminals: [
				{
					terminalId: "setup",
					createdAt: 1,
					customTitle: WORKSPACE_SETUP_TERMINAL_TITLE,
				},
				{ terminalId: "agent", createdAt: 2 },
			],
		});
		expect(shown(result.main)).toEqual(["terminal:setup", "terminal:agent"]);
		expect(shown(selectedTab(result.main))).toEqual(["terminal:agent"]);
	});

	it("moves off the setup tab it chose when the agent starts later", () => {
		const setupTerminal = {
			terminalId: "setup",
			createdAt: 1,
			customTitle: WORKSPACE_SETUP_TERMINAL_TITLE,
		};
		const first = reconcile({ openedEmpty: true, terminals: [setupTerminal] });
		expect(shown(selectedTab(first.main))).toEqual(["terminal:setup"]);
		const second = reconcile({
			main: first.main,
			openedEmpty: true,
			terminals: [setupTerminal, { terminalId: "agent", createdAt: 2 }],
		});
		expect(shown(selectedTab(second.main))).toEqual(["terminal:agent"]);
	});

	it("keeps a selected setup tab once the workspace shows anything else", () => {
		const main = layout([filePane], [terminalPane("setup")]);
		const setupTab = main.tabs[1]?.id ?? null;
		const result = reconcile({
			main: { ...main, activeTabId: setupTab },
			openedEmpty: true,
			terminals: [
				{
					terminalId: "setup",
					createdAt: 1,
					customTitle: WORKSPACE_SETUP_TERMINAL_TITLE,
				},
				{ terminalId: "agent", createdAt: 2 },
			],
		});
		expect(result.main.activeTabId).toBe(setupTab);
	});

	it("never opens tabs in a linked area", () => {
		const result = reconcile({
			linked: [layout([filePane])],
			chats: [chat("new")],
		});
		expect(result.linked[0]?.tabs).toHaveLength(1);
		expect(shown(result.main)).toEqual(["chat:new@terminal-new"]);
	});

	it("shows a chat, not a plain terminal tab, when both claim one terminal", () => {
		const older = (state: Layout): Layout => ({
			...state,
			tabs: state.tabs.map((tab, index) => ({ ...tab, createdAt: index })),
		});
		const both = reconcile({
			main: older(layout([terminalPane("t")], [chatPane("t", "s")])),
		});
		expect(shown(both.main)).toEqual(["chat:s@t"]);
		const terminalFirst = reconcile({
			main: layout([terminalPane("t")]),
			chats: [chat("s", { terminalId: "t" })],
			terminals: [{ terminalId: "t" }],
		});
		expect(shown(terminalFirst.main)).toEqual(["chat:s@t"]);
	});

	it("does not reopen a hidden conversation as a terminal tab", () => {
		const result = reconcile({
			chats: [chat("closed-here", { terminalId: "t" })],
			terminals: [{ terminalId: "t" }],
			hiding: { ...noHiding, isChatClosedHere: (id) => id === "closed-here" },
		});
		expect(result.changed).toBe(false);
	});

	it("keeps a stored chat reopened here when the box reports it closed", () => {
		const result = reconcile({
			main: layout([chatPane("x", "reopened")], [chatPane("y", "gone")]),
			chats: [
				chat("reopened", { live: false, closedAt: 5 }),
				chat("gone", { live: false, closedAt: 5 }),
			],
			shownFromStoredChats: new Set(["reopened", "gone"]),
			hiding: { ...noHiding, isChatReopenedHere: (id) => id === "reopened" },
		});
		expect(shown(result.main)).toEqual(["chat:reopened@x"]);
	});
});
