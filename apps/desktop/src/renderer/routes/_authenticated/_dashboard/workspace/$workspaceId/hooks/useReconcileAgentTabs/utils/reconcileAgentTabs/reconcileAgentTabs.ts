import {
	type CreatePaneInput,
	createWorkspaceStore,
	type WorkspaceState,
} from "@superset/panes";
import { WORKSPACE_SETUP_TERMINAL_TITLE } from "@superset/shared/project-config";
import type {
	ChatPaneData,
	PaneViewerData,
	TerminalPaneData,
} from "../../../../types";
import {
	agentPaneClaims,
	claimKeys,
	isAgentPane,
	isClaimed,
	paneClaimKeys,
} from "../../../../utils/agentPaneClaims";
import {
	type ChatConversation,
	chatConversations,
	type ListedChatSession,
} from "../chatConversations";

type Layout = WorkspaceState<PaneViewerData>;

export interface ListedTerminalSession {
	terminalId: string;
	createdAt?: number;
	customTitle?: string | null;
}

export interface AgentTabHiding {
	isChatClosedHere: (sessionId: string) => boolean;
	isChatTerminalHidden: (terminalId: string) => boolean;
	isTerminalHidden: (terminalId: string) => boolean;
	isChatReopenedHere: (sessionId: string) => boolean;
}

export interface ReconcileAgentTabsInput {
	main: Layout;
	linked: readonly Layout[];
	chats?: readonly ListedChatSession[];
	terminals?: readonly ListedTerminalSession[];
	presetFor: (harness: string) => string | null | undefined;
	hiding: AgentTabHiding;
	shownFromStoredChats?: ReadonlySet<string>;
	seenSetupTerminalIds?: ReadonlySet<string>;
	openedEmpty: boolean;
}

export interface ReconcileAgentTabsResult {
	main: Layout;
	linked: Layout[];
	changed: boolean;
}

interface PaneChange {
	data?: ChatPaneData;
	area: number;
	tabId: string;
	paneId: string;
}

interface NewTab {
	at: number;
	chat: boolean;
	setup: boolean;
	pane: CreatePaneInput<PaneViewerData>;
}

/**
 * The one writer of agent tabs. Every open agent conversation gets one pane
 * across the pane areas unless this desktop hid it; a chat closed by a person
 * elsewhere loses its pane; duplicates collapse to the oldest tab. Idempotent.
 */
export function reconcileAgentTabs(
	input: ReconcileAgentTabsInput,
): ReconcileAgentTabsResult {
	const areas = [input.main, ...input.linked];
	const conversations = chatConversations(input.chats ?? []);
	const changes = paneChanges(input, areas, conversations);
	const kept = areas.map((layout, area) =>
		applyPaneChanges(
			layout,
			changes.filter((ref) => ref.area === area),
		),
	);
	const [keptMain, ...keptLinked] = kept as [Layout, ...Layout[]];
	const newTabs = tabsToAdd(input, kept, conversations);
	if (changes.length === 0 && newTabs.length === 0) {
		return { main: input.main, linked: [...input.linked], changed: false };
	}
	return {
		main: withNewTabs(
			keptMain,
			newTabs,
			input.openedEmpty,
			new Set([
				...setupTerminalIds(input.terminals),
				...(input.seenSetupTerminalIds ?? []),
			]),
		),
		linked: keptLinked,
		changed: true,
	};
}

function paneChanges(
	input: ReconcileAgentTabsInput,
	areas: readonly Layout[],
	conversations: readonly ChatConversation[],
): PaneChange[] {
	const chatById = new Map(
		(input.chats ?? []).map((chat) => [chat.sessionId, chat]),
	);
	const conversationOf = new Map(
		conversations.flatMap((conversation) =>
			conversation.sessionIds.map((sessionId) => [sessionId, conversation]),
		),
	);
	const openOnTerminal = new Set(
		conversations.flatMap((conversation) =>
			conversation.open ? terminalsOf(conversation) : [],
		),
	);
	const chatWantedOn = new Set(
		conversations.flatMap((conversation) =>
			wantsChatPane(input, conversation) ? terminalsOf(conversation) : [],
		),
	);
	const panes = panesOldestTabFirst(areas).filter(({ pane }) =>
		isAgentPane(pane),
	);
	const shownSessions = new Set<string>();
	const shownChatTerminals = new Set<string>();
	const changes: PaneChange[] = [];
	for (const { area, tab, pane } of panes) {
		if (pane.kind !== "chat-v3") continue;
		const { terminalId, sessionId } = paneClaimKeys(pane);
		if (!sessionId) continue;
		const next = resumedChat(
			input,
			pane.data as ChatPaneData,
			chatById.get(sessionId),
			conversationOf.get(sessionId),
		);
		const shownId = next?.sessionId ?? sessionId;
		if (
			shownSessions.has(shownId) ||
			(terminalId && shownChatTerminals.has(terminalId)) ||
			(input.chats &&
				!next &&
				!(terminalId && openOnTerminal.has(terminalId)) &&
				(closedByUserElsewhere(input, chatById, conversationOf, sessionId) ||
					storedChatTheBoxClosed(input, chatById, sessionId)))
		) {
			changes.push({ area, tabId: tab.id, paneId: pane.id });
			continue;
		}
		if (next)
			changes.push({ area, tabId: tab.id, paneId: pane.id, data: next });
		shownSessions.add(shownId);
		if (terminalId) shownChatTerminals.add(terminalId);
	}
	const shownTerminals = new Set<string>();
	for (const { area, tab, pane } of panes) {
		if (pane.kind !== "terminal") continue;
		const { terminalId } = paneClaimKeys(pane);
		if (!terminalId) continue;
		if (
			shownTerminals.has(terminalId) ||
			shownChatTerminals.has(terminalId) ||
			chatWantedOn.has(terminalId)
		) {
			changes.push({ area, tabId: tab.id, paneId: pane.id });
			continue;
		}
		shownTerminals.add(terminalId);
	}
	return changes;
}

function chatAgent(id: string, chat: ListedChatSession) {
	return {
		id,
		...(chat.harnessSessionId ? { sessionId: chat.harnessSessionId } : {}),
	};
}

function resumedChat(
	input: ReconcileAgentTabsInput,
	data: ChatPaneData,
	source: ListedChatSession | undefined,
	conversation: ChatConversation | undefined,
): ChatPaneData | undefined {
	if (
		!source?.closedAt ||
		source.live ||
		source.closedByUser ||
		data.agentSession ||
		data.awaitingMove ||
		!conversation ||
		!wantsChatPane(input, conversation) ||
		conversation.current.harness !== source.harness
	)
		return;
	const { current } = conversation;
	const { launchPrompt: _prompt, launchSessionId: _launch, ...rest } = data;
	return {
		...rest,
		sessionId: current.sessionId,
		...(data.agent ? { agent: chatAgent(data.agent.id, current) } : {}),
	};
}

function panesOldestTabFirst(areas: readonly Layout[]) {
	return areas
		.flatMap((layout, area) =>
			layout.tabs.flatMap((tab) =>
				Object.values(tab.panes).map((pane) => ({ area, tab, pane })),
			),
		)
		.map((entry, order) => ({ ...entry, order }))
		.sort(
			(a, b) =>
				(a.tab.createdAt ?? 0) - (b.tab.createdAt ?? 0) || a.order - b.order,
		);
}

function closedByUserElsewhere(
	input: ReconcileAgentTabsInput,
	chatById: ReadonlyMap<string, ListedChatSession>,
	conversationOf: ReadonlyMap<string, ChatConversation>,
	sessionId: string,
): boolean {
	const chat = chatById.get(sessionId);
	return (
		chat?.closedByUser === true &&
		!chat.live &&
		!conversationOf.get(sessionId)?.open &&
		!input.hiding.isChatReopenedHere(sessionId)
	);
}

function storedChatTheBoxClosed(
	input: ReconcileAgentTabsInput,
	chatById: ReadonlyMap<string, ListedChatSession>,
	sessionId: string,
): boolean {
	const chat = chatById.get(sessionId);
	return (
		!!input.shownFromStoredChats?.has(sessionId) &&
		!(chat && !chat.closedAt) &&
		!input.hiding.isChatReopenedHere(sessionId)
	);
}

function terminalsOf(conversation: ChatConversation): string[] {
	return [
		conversation.key,
		conversation.current.terminalId,
		conversation.current.launchTerminalId,
	].filter((id): id is string => !!id);
}

function hiddenHere(
	input: ReconcileAgentTabsInput,
	conversation: ChatConversation,
): boolean {
	return (
		input.hiding.isChatTerminalHidden(conversation.key) ||
		conversation.sessionIds.some(input.hiding.isChatClosedHere)
	);
}

function wantsChatPane(
	input: ReconcileAgentTabsInput,
	conversation: ChatConversation,
): boolean {
	return (
		conversation.open &&
		!!input.presetFor(conversation.current.harness) &&
		!hiddenHere(input, conversation)
	);
}

function tabsToAdd(
	input: ReconcileAgentTabsInput,
	areas: readonly Layout[],
	conversations: ChatConversation[],
): NewTab[] {
	const claims = agentPaneClaims(areas);
	const newTabs: NewTab[] = [];
	conversations.sort((a, b) => a.updatedAt - b.updatedAt);
	for (const conversation of conversations) {
		const { current } = conversation;
		if (!conversation.open) continue;
		const presetId = input.presetFor(current.harness);
		if (!presetId) continue;
		const keys = {
			terminalIds: terminalsOf(conversation),
			sessionIds: conversation.sessionIds,
		};
		const shown = isClaimed(claims, keys);
		claimKeys(claims, keys);
		if (shown || hiddenHere(input, conversation)) continue;
		newTabs.push({
			at: conversation.updatedAt,
			chat: true,
			setup: false,
			pane: {
				kind: "chat-v3",
				data: {
					terminalId: conversation.key,
					sessionId: current.sessionId,
					agent: chatAgent(presetId, current),
					...(current.title ? { chatTitle: current.title } : {}),
				} satisfies ChatPaneData,
			},
		});
	}
	for (const terminal of input.terminals ?? []) {
		const { terminalId } = terminal;
		if (claims.terminalIds.has(terminalId)) continue;
		if (input.hiding.isTerminalHidden(terminalId)) continue;
		claims.terminalIds.add(terminalId);
		newTabs.push({
			at: terminal.createdAt ?? 0,
			chat: false,
			setup: isSetupTerminal(terminal),
			pane: {
				kind: "terminal",
				data: { terminalId } satisfies TerminalPaneData,
			},
		});
	}
	return newTabs.sort((a, b) => a.at - b.at);
}

function applyPaneChanges(layout: Layout, refs: readonly PaneChange[]): Layout {
	if (refs.length === 0) return layout;
	const store = createWorkspaceStore<PaneViewerData>({ initialState: layout });
	for (const { tabId, paneId, data } of refs) {
		if (data) store.getState().setPaneData({ paneId, data });
		else store.getState().closePane({ tabId, paneId, intent: "remove" });
	}
	return snapshot(store.getState());
}

export function isSetupTerminal(terminal: ListedTerminalSession): boolean {
	return terminal.customTitle === WORKSPACE_SETUP_TERMINAL_TITLE;
}

export function setupTerminalIds(
	terminals: readonly ListedTerminalSession[] = [],
): string[] {
	return terminals
		.filter(isSetupTerminal)
		.map((terminal) => terminal.terminalId);
}

function withNewTabs(
	layout: Layout,
	newTabs: readonly NewTab[],
	openedEmpty: boolean,
	setupTerminals: ReadonlySet<string>,
): Layout {
	if (newTabs.length === 0) return layout;
	const selectChat =
		openedEmpty &&
		layout.tabs.every((tab) =>
			Object.values(tab.panes).every((pane) => pane.kind === "terminal"),
		);
	const store = createWorkspaceStore<PaneViewerData>({ initialState: layout });
	const addedTabIds: string[] = [];
	let oldestNonSetupTabId: string | null = null;
	let newestChatTabId: string | null = null;
	for (const newTab of newTabs) {
		store.getState().addTab({ panes: [newTab.pane], focus: false });
		const tabId = store.getState().activeTabId;
		if (!tabId) continue;
		addedTabIds.push(tabId);
		if (!newTab.setup) oldestNonSetupTabId ??= tabId;
		if (newTab.chat) newestChatTabId = tabId;
	}
	const selected = tabToSelect({
		layout,
		newestChatTabId: selectChat ? newestChatTabId : null,
		oldestAddedTabId: oldestNonSetupTabId ?? addedTabIds[0] ?? null,
		// A workspace that opened empty and still shows only its setup script
		// had that tab chosen for it: the agent that starts after it wins.
		setupOnly:
			openedEmpty &&
			layout.tabs.length > 0 &&
			layout.tabs.every((tab) => isSetupTab(tab, setupTerminals)),
	});
	if (selected) store.getState().setActiveTab(selected);
	return snapshot(store.getState());
}

function tabToSelect({
	layout,
	newestChatTabId,
	oldestAddedTabId,
	setupOnly,
}: {
	layout: Layout;
	newestChatTabId: string | null;
	oldestAddedTabId: string | null;
	setupOnly: boolean;
}): string | null {
	const usersTab =
		!setupOnly && layout.tabs.some((tab) => tab.id === layout.activeTabId)
			? layout.activeTabId
			: null;
	return newestChatTabId ?? usersTab ?? oldestAddedTabId;
}

function isSetupTab(
	tab: Layout["tabs"][number],
	setupTerminals: ReadonlySet<string>,
): boolean {
	const panes = Object.values(tab.panes);
	return (
		panes.length > 0 &&
		panes.every((pane) => {
			const { terminalId } = paneClaimKeys(pane);
			return (
				pane.kind === "terminal" &&
				!!terminalId &&
				setupTerminals.has(terminalId)
			);
		})
	);
}

function snapshot(state: Layout): Layout {
	return {
		version: state.version,
		tabs: state.tabs,
		activeTabId: state.activeTabId,
	};
}
