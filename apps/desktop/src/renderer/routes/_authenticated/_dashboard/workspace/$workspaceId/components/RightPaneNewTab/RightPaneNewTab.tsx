import { Trans, useLingui } from "@lingui/react/macro";
import type { CreatePaneInput, WorkspaceStore } from "@superset/panes";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { LuMessagesSquare } from "react-icons/lu";
import { useWorkspaceHostTarget } from "renderer/hooks/host-service/useWorkspaceHostUrl";
import { type HotkeyId, useHotkeyDisplay } from "renderer/hotkeys";
import { CloudSection } from "renderer/routes/_authenticated/_dashboard/components/CloudSection";
import { useWorkspace } from "renderer/routes/_authenticated/_dashboard/workspace/providers/WorkspaceProvider";
import { EmptyTabActionButton } from "renderer/screens/main/components/WorkspaceView/ContentView/TabsContent/components/EmptyTabActionButton";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";
import { useDefaultBrowserUrl } from "../../hooks/useDefaultBrowserUrl";
import { useNewTabLists } from "../../hooks/useNewTabLists";
import type { OpenSideChat } from "../../hooks/usePaneRegistry/hooks/useSideChat";
import { useTerminalLauncher } from "../../hooks/useTerminalLauncher";
import type { PaneViewerData } from "../../types";
import { NewTabPagesSection } from "./components/NewTabPagesSection";
import { NewTabPullRequestsSection } from "./components/NewTabPullRequestsSection";
import { createRightPane, getRightPaneOptions } from "./paneOptions";
import { visibleMainChat } from "./utils/visibleMainChat";

const TILE_CLASS =
	"h-auto min-h-9 min-w-0 flex-wrap gap-y-1 bg-muted/40 py-1.5 hover:bg-accent/60 [&>span:first-child]:min-w-0 [&>span:first-child]:max-w-full [&>span:first-child>span:last-child]:whitespace-normal [&>span:first-child>span:last-child]:break-words [&>span:last-child]:ml-auto";

interface RightPaneNewTabProps {
	mainStore: StoreApi<WorkspaceStore<PaneViewerData>>;
	onOpenSideChat: OpenSideChat;
	onOpen: (pane: CreatePaneInput<PaneViewerData>) => boolean;
}

export function RightPaneNewTab({
	mainStore,
	onOpen,
	onOpenSideChat,
}: RightPaneNewTabProps) {
	const { i18n, t } = useLingui();
	const { workspace } = useWorkspace();
	const host = useWorkspaceHostTarget(workspace.id);
	const isMobilePaneEnabled =
		useFeatureFlagEnabled(FEATURE_FLAGS.MOBILE_PANE) === true;
	const mainChat = useStore(mainStore, visibleMainChat);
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
						{mainChat && (
							<EmptyTabActionButton
								label={t({ message: "Side chat" })}
								icon={LuMessagesSquare}
								display={[]}
								className={TILE_CLASS}
								onClick={() => void onOpenSideChat(mainChat, "", onOpen)}
							/>
						)}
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
