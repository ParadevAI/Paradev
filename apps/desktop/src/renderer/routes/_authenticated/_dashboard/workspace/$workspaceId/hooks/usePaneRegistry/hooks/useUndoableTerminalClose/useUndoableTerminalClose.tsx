import { Plural, Trans, useLingui } from "@lingui/react/macro";
import type {
	Pane,
	Tab,
	WorkspaceState,
	WorkspaceStore,
} from "@superset/panes";
import { toast } from "@superset/ui/sonner";
import { workspaceTrpc } from "@superset/workspace-client";
import { TerminalIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	confirmCloseTerminals,
	probeTerminalRunning,
} from "renderer/lib/terminal/confirm-close-terminals";
import { terminalRuntimeRegistry } from "renderer/lib/terminal/terminal-runtime-registry";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { useUndoStack } from "renderer/stores/undo-stack";
import type { StoreApi } from "zustand/vanilla";
import type { PaneViewerData, TerminalPaneData } from "../../../../types";
import {
	isTerminalClosing,
	markTerminalClosing,
	msUntilNextAbandonedTerminalClose,
	takeAbandonedTerminalCloses,
	unmarkTerminalClosing,
} from "../../../../utils/closingTerminals";
import { findTerminalPaneLocation } from "../../../../utils/focusTerminalPane";
import { PaneClosedToast } from "../../components/PaneClosedToast";
import { createClosedPaneBatches } from "../../utils/closedPaneBatches";
import { restoreInSavedLayout } from "./utils/restoreInSavedLayout";

const UNDO_WINDOW_MS = 10_000;

type PaneStore = StoreApi<WorkspaceStore<PaneViewerData>>;

interface ClosedTerminal {
	pane: Pane<PaneViewerData>;
	store: PaneStore;
	slot: { tab: Tab<PaneViewerData>; index: number } | null;
	terminalId: string;
	title: string;
}

export function useUndoableTerminalClose({
	workspaceId,
	store,
	linkedStores,
	revealLinkedStores,
	onKilled,
}: {
	workspaceId: string;
	store: PaneStore;
	linkedStores?: readonly PaneStore[];
	revealLinkedStores?: () => void;
	onKilled: (terminalId: string) => void;
}): (pane: Pane<PaneViewerData>, title?: string) => void {
	const { t } = useLingui();
	const collections = useCollections();
	const utils = workspaceTrpc.useUtils();
	const killTerminal = useCallback(
		async (terminalId: string) => {
			try {
				await utils.client.terminal.killSession.mutate({
					terminalId,
					workspaceId,
				});
			} catch (error) {
				console.warn("[terminal] could not kill the closed terminal", error);
				return false;
			}
			onKilled(terminalId);
			terminalRuntimeRegistry.dispose(terminalId);
			await utils.terminal.list.invalidate({ workspaceId }).catch(() => {});
			return true;
		},
		[utils, workspaceId, onKilled],
	);
	const isShown = useCallback(
		(terminalId: string) =>
			[store, ...(linkedStores ?? [])].some((candidate) =>
				findTerminalPaneLocation(candidate.getState(), terminalId),
			),
		[store, linkedStores],
	);
	const restoreAfterLeaving = useCallback(
		(terminal: ClosedTerminal) => {
			const layoutSlot =
				terminal.store === store ? "paneLayout" : "rightPaneLayout";
			const row = collections.workspaceLocalState.get(workspaceId);
			if (!row) return;
			const restored = restoreInSavedLayout(
				row[layoutSlot] as WorkspaceState<PaneViewerData> | undefined,
				terminal,
			);
			if (!restored) return;
			collections.workspaceLocalState.update(workspaceId, (draft) => {
				draft[layoutSlot] = restored;
			});
		},
		[collections.workspaceLocalState, workspaceId, store],
	);
	const confirmLabels = {
		title: t({ message: "A process is still running in this terminal" }),
		description: t({
			message: "Closing this terminal will end the running process.",
		}),
		confirmLabel: t({ message: "Close terminal" }),
	};
	const killFailedMessage = t({ message: "Couldn't close the terminal" });
	const latest = useRef({
		killTerminal,
		isShown,
		killFailedMessage,
		confirmLabels,
		mainStore: store,
		revealLinkedStores,
		restoreAfterLeaving,
	});
	latest.current = {
		killTerminal,
		isShown,
		killFailedMessage,
		confirmLabels,
		mainStore: store,
		revealLinkedStores,
		restoreAfterLeaving,
	};
	const confirmClose = useCallback(
		(terminalId: string) =>
			confirmCloseTerminals(
				[terminalId],
				(id) => probeTerminalRunning(utils, workspaceId, id),
				latest.current.confirmLabels,
			),
		[utils, workspaceId],
	);
	const previousTabs = useRef(new Map<PaneStore, Tab<PaneViewerData>[]>());

	useEffect(() => {
		const tracked = previousTabs.current;
		const unsubscribes = [store, ...(linkedStores ?? [])].map((paneStore) => {
			tracked.set(paneStore, paneStore.getState().tabs);
			return paneStore.subscribe((_state, previous) => {
				tracked.set(paneStore, previous.tabs);
			});
		});
		return () => {
			for (const unsubscribe of unsubscribes) unsubscribe();
			tracked.clear();
		};
	}, [store, linkedStores]);

	const [batches] = useState(() => {
		const lifecycle = { unmounted: false };
		const pending = new Set<string>();
		const finishClose = (terminalId: string, terminal?: ClosedTerminal) => {
			if (!isTerminalClosing(terminalId)) return;
			if (!lifecycle.unmounted && latest.current.isShown(terminalId)) {
				unmarkTerminalClosing(terminalId);
				return;
			}
			void latest.current
				.killTerminal(terminalId)
				.then((killed) => {
					if (killed) return;
					if (terminal) restore(terminal);
					if (!lifecycle.unmounted) {
						toast.error(latest.current.killFailedMessage);
					}
				})
				.finally(() => unmarkTerminalClosing(terminalId));
		};
		const restore = (terminal: ClosedTerminal) => {
			const { terminalId, store, slot, pane } = terminal;
			pending.delete(terminalId);
			if (!isTerminalClosing(terminalId)) return;
			unmarkTerminalClosing(terminalId);
			if (lifecycle.unmounted) {
				latest.current.restoreAfterLeaving(terminal);
				return;
			}
			if (latest.current.isShown(terminalId)) return;
			const state = store.getState();
			if (slot) state.insertTab(slot);
			else state.addTab({ panes: [pane] });
			if (store !== latest.current.mainStore)
				latest.current.revealLinkedStores?.();
		};
		const { push, remove } = useUndoStack.getState();
		const closed = createClosedPaneBatches<ClosedTerminal>({
			show: ({ id, panes: terminals }) => {
				push({ id, undo: () => closed.undo(id) });
				toast.custom(
					() => (
						<PaneClosedToast
							durationMs={UNDO_WINDOW_MS}
							heading={
								terminals.length === 1 ? (
									<Trans>Terminal closed</Trans>
								) : (
									<Plural
										one="# terminal closed"
										other="# terminals closed"
										value={terminals.length}
									/>
								)
							}
							icon={<TerminalIcon className="size-4" />}
							onUndo={() => closed.undo(id)}
							titles={terminals.map((terminal) => terminal.title)}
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
			restore,
			stop: (terminal) => {
				pending.delete(terminal.terminalId);
				finishClose(terminal.terminalId, terminal);
			},
		});
		let confirmations: Promise<unknown> = Promise.resolve();
		const afterConfirm = (
			terminal: ClosedTerminal,
			confirm: () => Promise<boolean>,
		) => {
			pending.add(terminal.terminalId);
			confirmations = confirmations
				.then(confirm)
				.then((confirmed) => {
					if (!confirmed) restore(terminal);
					else if (lifecycle.unmounted) {
						pending.delete(terminal.terminalId);
						finishClose(terminal.terminalId, terminal);
					} else closed.add(terminal);
				})
				.catch((error: unknown) => {
					console.warn("[terminal] could not confirm the close", error);
					restore(terminal);
				});
		};
		return { closed, finishClose, afterConfirm, lifecycle, pending };
	});

	useEffect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const finishAbandonedCloses = () => {
			for (const terminalId of takeAbandonedTerminalCloses(workspaceId)) {
				batches.finishClose(terminalId);
			}
			const wait = msUntilNextAbandonedTerminalClose(workspaceId);
			if (wait !== null) timer = setTimeout(finishAbandonedCloses, wait);
		};
		finishAbandonedCloses();
		return () => clearTimeout(timer);
	}, [workspaceId, batches]);

	useEffect(() => {
		batches.lifecycle.unmounted = false;
		return () => {
			batches.lifecycle.unmounted = true;
			batches.closed.flush();
		};
	}, [batches]);

	return useCallback(
		(pane, title) => {
			const { terminalId } = pane.data as TerminalPaneData;
			if (batches.pending.has(terminalId)) return;
			const alreadyKilled =
				isTerminalClosing(terminalId) ||
				terminalRuntimeRegistry.isSessionEnded(terminalId, pane.id);
			markTerminalClosing(workspaceId, terminalId);
			if (alreadyKilled) {
				batches.finishClose(terminalId);
				return;
			}
			let owner = store;
			let index = -1;
			for (const [paneStore, tabs] of previousTabs.current) {
				index = tabs.findIndex((tab) => tab.panes[pane.id] !== undefined);
				if (index === -1) continue;
				owner = paneStore;
				break;
			}
			const tab = previousTabs.current.get(owner)?.[index];
			batches.afterConfirm(
				{
					pane,
					store: owner,
					slot:
						tab && Object.keys(tab.panes).length === 1 ? { tab, index } : null,
					terminalId,
					title: pane.titleOverride ?? title ?? t({ message: "Terminal" }),
				},
				() => confirmClose(terminalId),
			);
		},
		[batches, workspaceId, store, t, confirmClose],
	);
}
