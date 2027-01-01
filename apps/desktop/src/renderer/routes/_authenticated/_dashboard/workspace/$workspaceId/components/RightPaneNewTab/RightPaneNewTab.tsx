import { Trans, useLingui } from "@lingui/react/macro";
import type { CreatePaneInput, Pane } from "@superset/panes";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { useState, useSyncExternalStore } from "react";
import { LuMessagesSquare } from "react-icons/lu";
import { useWorkspaceHostTarget } from "renderer/hooks/host-service/useWorkspaceHostUrl";
import { type HotkeyId, useHotkeyDisplay } from "renderer/hotkeys";
import { CloudSection } from "renderer/routes/_authenticated/_dashboard/components/CloudSection";
import { useWorkspace } from "renderer/routes/_authenticated/_dashboard/workspace/providers/WorkspaceProvider";
import { EmptyTabActionButton } from "renderer/screens/main/components/WorkspaceView/ContentView/TabsContent/components/EmptyTabActionButton";
import { useDefaultBrowserUrl } from "../../hooks/useDefaultBrowserUrl";
import { useNewTabLists } from "../../hooks/useNewTabLists";
import type { MainChatSource } from "../../hooks/usePaneRegistry/hooks/useMainChatSource";
import { useTerminalLauncher } from "../../hooks/useTerminalLauncher";
import type { ChatPaneData, PaneViewerData } from "../../types";
import { NewTabPagesSection } from "./components/NewTabPagesSection";
import { NewTabPullRequestsSection } from "./components/NewTabPullRequestsSection";
import { createRightPane, getRightPaneOptions } from "./paneOptions";

const TILE_CLASS =
	"h-auto min-h-9 min-w-0 flex-wrap gap-y-1 bg-muted/40 py-1.5 hover:bg-accent/60 [&>span:first-child]:min-w-0 [&>span:first-child]:max-w-full [&>span:first-child>span:last-child]:whitespace-normal [&>span:first-child>span:last-child]:break-words [&>span:last-child]:ml-auto";

interface RightPaneNewTabProps {
	mainChatSource: MainChatSource;
	onOpen: (pane: CreatePaneInput<PaneViewerData>) => void;
	onOpenSideChat: (mainChat: Pane<PaneViewerData>) => Promise<unknown>;
}

export function RightPaneNewTab({
	mainChatSource,
	onOpen,
	onOpenSideChat,
}: RightPaneNewTabProps) {
	const mainChat = useSyncExternalStore(
		mainChatSource.subscribe,
		mainChatSource.getSnapshot,
	);
	const mainTitle =
		mainChat?.titleOverride ?? (mainChat?.data as ChatPaneData)?.chatTitle;
	const [openingSideChat, setOpeningSideChat] = useState(false);
	const { i18n, t } = useLingui();
	const { workspace } = useWorkspace();
	const host = useWorkspaceHostTarget(workspace.id);
	const isMobilePaneEnabled =
		useFeatureFlagEnabled(FEATURE_FLAGS.MOBILE_PANE) === true;
	const launcher = useTerminalLauncher();
	const browserUrl = useDefaultBrowserUrl();
	const { pages, pullRequests } = useNewTabLists(workspace.id);
	const hotkeyKeys: Partial<Record<HotkeyId, string[]>> = {
		NEW_GROUP: useHotkeyDisplay("NEW_GROUP").keys,
		NEW_BROWSER: useHotkeyDisplay("NEW_BROWSER").keys,
		OPEN_DIFF_VIEWER: useHotkeyDisplay("OPEN_DIFF_VIEWER").keys,
	};
	const options = getRightPaneOptions({
		sandbox: host.status === "ready" && host.kind === "sandbox",
		mobilePane: isMobilePaneEnabled,
	});

	return (
		<div className="flex h-full w-full overflow-y-auto">
			<div className="mx-auto w-full max-w-[640px] space-y-4 p-4">
				<CloudSection title={<Trans>Tools</Trans>}>
					<div className="grid grid-cols-[repeat(auto-fill,minmax(min(220px,100%),1fr))] gap-2 px-1">
						{options.map((option) => (
							<EmptyTabActionButton
								key={option.kind}
								label={i18n._(option.label)}
								icon={option.Icon}
								display={
									option.hotkeyId ? (hotkeyKeys[option.hotkeyId] ?? []) : []
								}
								className={TILE_CLASS}
								onClick={() =>
									onOpen(
										createRightPane(option.kind, {
											mintTerminalId: launcher.mint,
											browserUrl,
										}),
									)
								}
							/>
						))}
						<EmptyTabActionButton
							label={t({ message: "Side chat" })}
							hint={
								mainChat
									? mainTitle
										? t({ message: `Ask about “${mainTitle}”` })
										: t({ message: "Ask about the main chat" })
									: t({ message: "Open a chat first" })
							}
							icon={LuMessagesSquare}
							display={[]}
							className={TILE_CLASS}
							disabled={!mainChat || openingSideChat}
							onClick={() => {
								if (!mainChat) return;
								setOpeningSideChat(true);
								void onOpenSideChat(mainChat).finally(() =>
									setOpeningSideChat(false),
								);
							}}
						/>
					</div>
				</CloudSection>
				<NewTabPagesSection pages={pages} onOpen={onOpen} />
				<NewTabPullRequestsSection
					pullRequests={pullRequests}
					onOpen={onOpen}
				/>
			</div>
		</div>
	);
}
