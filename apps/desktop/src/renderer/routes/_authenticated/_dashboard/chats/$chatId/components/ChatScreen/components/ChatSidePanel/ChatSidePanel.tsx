import { useLingui } from "@lingui/react/macro";
import { type PaneActionConfig, Workspace } from "@superset/panes";
import { useCallback, useEffect, useMemo, useState } from "react";
import { LuMaximize2, LuMinimize2, LuX } from "react-icons/lu";
import { reportRendererError } from "renderer/lib/report-renderer-error";
import { RightPaneHeaderButton } from "renderer/routes/_authenticated/_dashboard/components/RightPaneHeaderButton";
import { RightSidebarToggle } from "renderer/routes/_authenticated/_dashboard/components/RightSidebarToggle";
import { WindowChrome } from "renderer/routes/_authenticated/_dashboard/components/WindowChrome";
import { WindowControlsInset } from "renderer/routes/_authenticated/_dashboard/components/WindowControlsInset";
import {
	titleBarTabBarProps,
	useIsInTitleBarShell,
	useTitleBarSideSlot,
} from "renderer/routes/_authenticated/_dashboard/providers/TitleBarSlotsProvider";
import { useChatTriggers } from "../../../ChatDetailsPanel";
import { useCloseGonePanes } from "../../hooks/useCloseGonePanes";
import type { SidePanel } from "../../hooks/useSidePanel";
import type { SidePaneData } from "../../types";
import { isPreviewTab, NEW_TAB } from "../../utils/sidePanes";
import { useSidePaneRegistry } from "./hooks/useSidePaneRegistry";
import {
	type SidePanelContent,
	SidePanelProvider,
} from "./providers/SidePanelProvider";

const triggerIdOf = (data: SidePaneData) =>
	data.kind === "trigger" ? data.triggerId : null;

interface ChatSidePanelProps extends Omit<SidePanelContent, "triggers"> {
	panel: Pick<
		SidePanel,
		"store" | "mode" | "toggle" | "toggleFullScreen" | "closePanes"
	>;
	/** The keyboard is here and not in the conversation. */
	isFocused: boolean;
}

/** The tabs beside a chat's conversation: a workspace's right pane, with the chat's own things in it. */
export function ChatSidePanel({
	panel,
	isFocused,
	...content
}: ChatSidePanelProps) {
	const { t } = useLingui();
	const { store, mode, toggle, toggleFullScreen, closePanes } = panel;
	const { state, chat, now, chats } = content;
	const isFullScreen = mode === "expanded";
	const isInShell = useIsInTitleBarShell();
	const triggers = useChatTriggers({
		chatId: chat.id,
		now,
		subscribe: chats.live.subscribe,
	});
	useCloseGonePanes({
		items: triggers.data?.triggers,
		idOf: triggerIdOf,
		closePanes,
	});
	const registry = useSidePaneRegistry({
		tasks: state.tasks,
		triggers: triggers.data?.triggers,
	});
	const closeSplit = useMemo<PaneActionConfig<SidePaneData>[]>(
		() => [
			{
				key: "close",
				label: t({ message: "Close pane" }),
				icon: <LuX className="size-3.5" />,
				onClick: ({ actions }) => actions.close(),
			},
		],
		[t],
	);
	useEffect(() => {
		if (!isFullScreen) return;
		const active = store.getState().getActivePane();
		if (active) store.getState().focusPane(active.pane.id);
	}, [isFullScreen, store]);
	// The slide's outer box is the one that shrinks to nothing when the panel closes.
	const [box, setBox] = useState<HTMLElement | null>(null);
	const measureBox = useCallback((node: HTMLDivElement | null) => {
		setBox(node?.closest<HTMLElement>("[data-sidebar-slide]") ?? null);
	}, []);
	const slot = useTitleBarSideSlot(box);

	return (
		<SidePanelProvider value={{ ...content, triggers }}>
			<div className="contents" data-pane-area="right" ref={measureBox}>
				<Workspace<SidePaneData>
					{...titleBarTabBarProps(slot, { paneArea: "right" })}
					store={store}
					registry={registry}
					appearance={isInShell ? "cards" : "default"}
					className={
						isInShell
							? "rounded-[10px] border border-border bg-background"
							: undefined
					}
					flush={isInShell}
					isFocused={isFocused}
					paneActions={closeSplit}
					onPaneError={reportRendererError}
					renameTabs={false}
					isPreviewTab={isPreviewTab}
					onTabClick={(tab) => {
						if (!isPreviewTab(tab)) return;
						for (const { id } of Object.values(tab.panes))
							store.getState().setPanePinned({ paneId: id, pinned: true });
					}}
					onAddTab={() => store.getState().addTab({ panes: [NEW_TAB] })}
					renderTabBarLeading={
						isFullScreen ? () => <WindowChrome /> : undefined
					}
					renderTabBarTrailing={() => (
						<div className="flex h-full items-center gap-1 pr-1">
							<RightPaneHeaderButton
								label={
									isFullScreen
										? t({ message: "Restore width" })
										: t({ message: "Expand" })
								}
								hotkeyId="TOGGLE_RIGHT_PANE_FULL_SCREEN"
								onClick={toggleFullScreen}
							>
								{isFullScreen ? (
									<LuMinimize2 className="size-4" strokeWidth={1.5} />
								) : (
									<LuMaximize2 className="size-4" strokeWidth={1.5} />
								)}
							</RightPaneHeaderButton>
							<RightSidebarToggle compact isOpen onToggle={toggle} />
							<WindowControlsInset />
						</div>
					)}
				/>
			</div>
		</SidePanelProvider>
	);
}
