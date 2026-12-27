import {
	type CreatePaneInput,
	createWorkspaceStore,
	type PaneRegistry,
} from "@superset/panes";
import { useQueryClient } from "@tanstack/react-query";
import { Monitor, TerminalSquare } from "lucide-react";
import { useState } from "react";
import { CommentBody } from "renderer/components/CommentBody";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { pullRequestDetailQueryOptions } from "renderer/routes/_authenticated/_dashboard/pull-requests/hooks/usePullRequestDetail";
import {
	pullRequestDiffQueryKey,
	pullRequestStackQueryKey,
} from "renderer/routes/_authenticated/_dashboard/pull-requests/utils/pullRequestClient";
import { fn } from "storybook/test";
import { useDefaultPaneActions } from "../../../../hooks/useDefaultPaneActions";
import { usePaneRegistry } from "../../../../hooks/usePaneRegistry";
import { BrowserErrorOverlay } from "../../../../hooks/usePaneRegistry/components/BrowserPane/components/BrowserErrorOverlay";
import { BrowserToolbar } from "../../../../hooks/usePaneRegistry/components/BrowserPane/components/BrowserToolbar";
import { DesktopPane } from "../../../../hooks/usePaneRegistry/components/DesktopPane";
import { TerminalSessionEndedFooter } from "../../../../hooks/usePaneRegistry/components/TerminalPane/components/TerminalSessionEndedFooter";
import { useTerminalLauncher } from "../../../../hooks/useTerminalLauncher";
import { placeInTabs } from "../../../../hooks/useWorkspacePaneLayout/utils/placeInTabs";
import { RightPaneLinkTargetProvider } from "../../../../providers/RightPaneLinkTargetProvider";
import { TabStatuses } from "../../../../providers/WorkspaceTabStatusProvider/WorkspaceTabStatusProvider";
import { FileDocumentStoreProvider } from "../../../../state/fileDocumentStore";
import type {
	PagePaneData,
	PagesListPaneData,
	PaneViewerData,
} from "../../../../types";
import { getPaneKey } from "../../../../utils/getPaneKey";
import { WorkspaceToolbar } from "../../../WorkspaceToolbar";
import { detail, pages, paneAnswers, prRef, workspace } from "../../fixtures";
import { RightPaneArea } from "../../RightPaneArea";

function pageContent(data: PagePaneData, onBack?: () => void) {
	const page = pages.find((item) => item.id === data.pageId);
	return (
		<div className="h-full overflow-y-auto p-6">
			{onBack && (
				<button
					type="button"
					onClick={onBack}
					className="mb-4 text-xs text-muted-foreground hover:text-foreground"
				>
					← Pages
				</button>
			)}
			<CommentBody body={`# ${data.title}\n\n${page?.body}`} />
		</div>
	);
}

export function StoryRightPane({
	panes,
}: {
	panes: CreatePaneInput<PaneViewerData>[];
}) {
	const organizationId = useActiveOrganizationId();
	const queryClient = useQueryClient();
	const [store] = useState(() => {
		const target = {
			repoFullName: prRef.repoFullName,
			prNumber: prRef.number,
			organizationId,
		};
		queryClient.setQueryData(pullRequestStackQueryKey(target), null);
		queryClient.setQueryData(
			pullRequestDiffQueryKey(target),
			paneAnswers["git.getDiffPatch"](),
		);
		queryClient.setQueryData(
			pullRequestDetailQueryOptions(target).queryKey,
			detail,
		);
		const store = createWorkspaceStore<PaneViewerData>({
			placePane: placeInTabs,
			getPaneKey,
		});
		for (const pane of panes) store.getState().addTab({ panes: [pane] });
		return store;
	});
	const launcher = useTerminalLauncher();
	const paneActions = useDefaultPaneActions({ launcher });
	const registry = usePaneRegistry({
		store,
		rightStore: store,
		launcher,
		onOpenDiff: fn(),
		onOpenFile: fn(),
		onRevealPath: fn(),
		onOpenSubagent: fn(),
		onSearch: fn(),
	});
	const offlineRegistry: PaneRegistry<PaneViewerData> = {
		...registry,
		page: {
			getIcon: registry.page?.getIcon,
			getTitle: registry.page?.getTitle,
			renderPane: (ctx) => pageContent(ctx.pane.data as PagePaneData),
		},
		"pages-list": {
			getIcon: registry["pages-list"]?.getIcon,
			getTitle: registry["pages-list"]?.getTitle,
			renderPane: (ctx) => {
				const { page } = ctx.pane.data as PagesListPaneData;
				return page
					? pageContent(page, () =>
							ctx.actions.updateData({ kind: "pages-list" }),
						)
					: registry["pages-list"]?.renderPane(ctx);
			},
		},
		desktop: {
			getIcon: () => <Monitor className="size-3.5" />,
			getTitle: () => "Desktop",
			renderPane: () => <DesktopPane desktopUrl={null} />,
		},
		browser: {
			...registry.browser,
			renderToolbar: (ctx) => (
				<BrowserToolbar
					paneId={ctx.pane.id}
					currentUrl="http://localhost:3000"
					faviconUrl={null}
					isLoading={false}
					canGoBack={false}
					canGoForward={false}
					onGoBack={fn()}
					onGoForward={fn()}
					onNavigate={fn()}
					onReload={fn()}
				/>
			),
			renderPane: () => (
				<div className="relative size-full">
					<BrowserErrorOverlay
						error={{
							code: -102,
							description: "ERR_CONNECTION_REFUSED",
							url: "http://localhost:3000",
						}}
						onRetry={fn()}
					/>
				</div>
			),
		},
		terminal: {
			getIcon: () => <TerminalSquare className="size-3.5" />,
			getTitle: registry.terminal?.getTitle,
			renderPane: (ctx) => (
				<div className="flex h-full flex-col bg-background p-3">
					<pre className="flex-1 font-mono text-xs">
						{"$ bun run build\nCompiled 12 modules in 84ms\nDone"}
					</pre>
					<TerminalSessionEndedFooter
						terminalId="build"
						terminalInstanceId={ctx.pane.id}
						onNewShell={fn()}
						onClose={ctx.actions.close}
					/>
				</div>
			),
		},
	};
	const [expanded, setExpanded] = useState(false);
	return (
		<TabStatuses.Provider value={new Map()}>
			<FileDocumentStoreProvider stores={[store]}>
				<RightPaneLinkTargetProvider value={{ store, reveal: fn() }}>
					<div
						className={
							expanded ? "fixed inset-6 z-10 bg-background" : "size-full"
						}
					>
						<RightPaneArea
							store={store}
							registry={offlineRegistry}
							paneActions={paneActions}
							contextMenuActions={[]}
							onBeforeCloseTab={() => true}
							toolbar={
								<WorkspaceToolbar
									run={{
										definition: {
											source: "project-config",
											projectId: workspace.projectId,
											commands: ["bun run dev"],
										},
										isRunning: true,
										isPending: false,
										canForceStop: true,
										runningState: {
											terminalId: "dev",
											workspaceId: workspace.id,
											state: "running",
											command: "bun run dev",
											definitionSource: "project-config",
											startedAt: workspace.createdAt.getTime(),
										},
										forceStopWorkspaceRun: fn(),
										toggleWorkspaceRun: fn(),
									}}
									isRightPaneOpen
									onToggleRightPane={fn()}
									showWindowControls={false}
								/>
							}
							isFullScreen={expanded}
							onToggleFullScreen={() => setExpanded(!expanded)}
							isFocused
						/>
					</div>
				</RightPaneLinkTargetProvider>
			</FileDocumentStoreProvider>
		</TabStatuses.Provider>
	);
}
