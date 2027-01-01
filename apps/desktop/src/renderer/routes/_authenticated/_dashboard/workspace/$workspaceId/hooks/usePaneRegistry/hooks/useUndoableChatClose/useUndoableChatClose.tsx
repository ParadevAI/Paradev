import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { forgetQuestionDrafts } from "@superset/chat/react";
import type { Pane, Tab, WorkspaceStore } from "@superset/panes";
import { toast } from "@superset/ui/sonner";
import { MessageSquareIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useUndoStack } from "renderer/stores/undo-stack";
import type { StoreApi } from "zustand/vanilla";
import type { ChatPaneData, PaneViewerData } from "../../../../types";
import { chatPaneLabel } from "../../../../utils/chatPaneLabel";
import {
	ignoreChatTerminal,
	isChatSessionClosed,
	markChatSessionClosed,
} from "../../../../utils/closedChatSessions";
import {
	addPendingChatStop,
	readPendingChatStops,
	removePendingChatStop,
} from "../../../../utils/pendingChatStops";
import { useChatWiring } from "../../components/ChatSession/hooks/useSessionClient";
import { PaneClosedToast } from "../../components/PaneClosedToast";
import { useChatSubagentStore } from "../../stores/chatSubagentStore";
import { createClosedPaneBatches } from "../../utils/closedPaneBatches";
import { findStrayChatSessions } from "./utils/findStrayChatSessions";

const UNDO_WINDOW_MS = 10_000;

type PaneStore = StoreApi<WorkspaceStore<PaneViewerData>>;

interface ClosedChat {
	pane: Pane<PaneViewerData>;
	store: PaneStore;
	slot: { tab: Tab<PaneViewerData>; index: number } | null;
	sessionId: string;
	title: string;
	reopen: () => void;
	showAgain: () => void;
}

export function useUndoableChatClose({
	workspaceId,
	store,
	linkedStores,
	revealLinkedStores,
}: {
	workspaceId: string;
	store: PaneStore;
	linkedStores?: readonly PaneStore[];
	revealLinkedStores?: () => void;
}): (pane: Pane<PaneViewerData>) => void {
	const { t } = useLingui();
	const wiring = useChatWiring();
	const stopChat = useCallback(
		async (sessionId: string) => {
			const reopen = markChatSessionClosed(sessionId);
			try {
				await wiring.transport.closeSession({ sessionId, userClosed: true });
				return true;
			} catch (error) {
				console.warn("[acp-chat] could not stop the chat session", error);
				reopen();
				return false;
			}
		},
		[wiring.transport],
	);
	const stopStrayChats = useCallback(
		async (terminalId: string, closedSessionId: string | null) => {
			const sessions = await wiring.transport
				.listSessions({ workspaceId, limit: 200 })
				.catch((error: unknown) => {
					console.warn("[acp-chat] could not list chats to stop", error);
					return [];
				});
			const kept = new Set<string>([
				...readPendingChatStops(workspaceId),
				...(closedSessionId ? [closedSessionId] : []),
			]);
			for (const paneStore of [store, ...(linkedStores ?? [])]) {
				for (const tab of paneStore.getState().tabs) {
					for (const pane of Object.values(tab.panes)) {
						const { sessionId } = pane.data as Partial<ChatPaneData>;
						if (pane.kind === "chat-v3" && sessionId) kept.add(sessionId);
					}
				}
			}
			for (const stray of findStrayChatSessions(sessions, terminalId, kept)) {
				markChatSessionClosed(stray.sessionId);
				void wiring.transport
					.closeSession({ sessionId: stray.sessionId })
					.catch((error: unknown) =>
						console.warn("[acp-chat] could not stop a stray chat", error),
					);
			}
		},
		[wiring.transport, workspaceId, store, linkedStores],
	);
	const latest = useRef({ mainStore: store, revealLinkedStores, stopChat, t });
	latest.current = { mainStore: store, revealLinkedStores, stopChat, t };
	const previousTabs = useRef(new Map<PaneStore, Tab<PaneViewerData>[]>());

	useEffect(() => {
		const tracked = previousTabs.current;
		const unsubscribes = [store, ...(linkedStores ?? [])].map((paneStore) => {
			tracked.set(paneStore, paneStore.getState().tabs);
			return paneStore.subscribe((_state, previous) => {
				// Newest last: a moved pane is also in the tabs of the store it left.
				tracked.delete(paneStore);
				tracked.set(paneStore, previous.tabs);
			});
		});
		return () => {
			for (const unsubscribe of unsubscribes) unsubscribe();
			tracked.clear();
		};
	}, [store, linkedStores]);

	const [batches] = useState(() => {
		const stopSession = (sessionId: string, showAgain?: () => void) => {
			if (!isChatSessionClosed(sessionId)) return;
			void latest.current
				.stopChat(sessionId)
				.then((stopped) => {
					if (!stopped) {
						showAgain?.();
						toast.error(
							latest.current.t({ message: "Couldn't stop the chat" }),
						);
					}
				})
				.finally(() => removePendingChatStop(sessionId));
		};
		const { push, remove } = useUndoStack.getState();
		const closed = createClosedPaneBatches<ClosedChat>({
			show: ({ id, panes: chats }) => {
				push({ id, undo: () => closed.undo(id) });
				toast.custom(
					() => (
						<PaneClosedToast
							durationMs={UNDO_WINDOW_MS}
							heading={
								chats.length === 1 ? (
									<Trans>Chat closed</Trans>
								) : (
									<Plural
										one="# chat closed"
										other="# chats closed"
										value={chats.length}
									/>
								)
							}
							icon={<MessageSquareIcon className="size-4" />}
							onUndo={() => closed.undo(id)}
							titles={chats.map((chat) => chat.title)}
						/>
					),
					{
						id,
						duration: UNDO_WINDOW_MS,
						onAutoClose: () => {
							remove(id);
							closed.expire(id);
						},
						onDismiss: () => {
							remove(id);
							closed.expire(id);
						},
					},
				);
			},
			hide: (id) => {
				remove(id);
				toast.dismiss(id);
			},
			restore: (chat) => {
				if (!isChatSessionClosed(chat.sessionId)) return;
				removePendingChatStop(chat.sessionId);
				chat.reopen();
				const state = chat.store.getState();
				if (chat.slot) state.insertTab(chat.slot);
				else state.addTab({ panes: [chat.pane] });
				if (chat.store !== latest.current.mainStore)
					latest.current.revealLinkedStores?.();
			},
			stop: (chat) => {
				const { terminalId } = chat.pane.data as ChatPaneData;
				stopSession(chat.sessionId, chat.showAgain);
				useChatSubagentStore.getState().forget(terminalId);
				forgetQuestionDrafts(chat.sessionId);
			},
		});
		return { closed, stopSession };
	});

	useEffect(() => {
		for (const sessionId of readPendingChatStops(workspaceId)) {
			batches.stopSession(sessionId);
		}
	}, [workspaceId, batches]);

	useEffect(() => () => batches.closed.flush(), [batches]);

	return useCallback(
		(pane) => {
			const data = pane.data as ChatPaneData;
			const { sessionId, terminalId } = data;
			const reopenTerminal = ignoreChatTerminal(terminalId);
			void stopStrayChats(terminalId, sessionId);
			if (!sessionId || isChatSessionClosed(sessionId)) return;
			let owner = store;
			let index = -1;
			for (const [paneStore, tabs] of [...previousTabs.current].reverse()) {
				index = tabs.findIndex((tab) => tab.panes[pane.id] !== undefined);
				if (index === -1) continue;
				owner = paneStore;
				break;
			}
			const tab = previousTabs.current.get(owner)?.[index];
			addPendingChatStop(workspaceId, sessionId, terminalId);
			const reopenSession = markChatSessionClosed(sessionId);
			batches.closed.add({
				pane,
				store: owner,
				slot:
					tab && Object.keys(tab.panes).length === 1 ? { tab, index } : null,
				sessionId,
				title:
					pane.titleOverride ?? chatPaneLabel(data) ?? t({ message: "Chat" }),
				reopen: () => {
					reopenSession();
					reopenTerminal();
				},
				showAgain: reopenTerminal,
			});
		},
		[batches, workspaceId, store, t, stopStrayChats],
	);
}
