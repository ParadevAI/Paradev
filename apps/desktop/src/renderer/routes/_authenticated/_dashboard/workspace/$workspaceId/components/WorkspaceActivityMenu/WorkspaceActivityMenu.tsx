import { Trans, useLingui } from "@lingui/react/macro";
import type { WorkspaceStore } from "@superset/panes";
import { headerTabClassName } from "@superset/ui/lib/header-controls";
import { Popover, PopoverAnchor, PopoverContent } from "@superset/ui/popover";
import { toast } from "@superset/ui/sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import { workspaceTrpc } from "@superset/workspace-client";
import { ArrowLeft, GitCompareArrows, ListTree } from "lucide-react";
import {
	type MouseEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { env } from "renderer/env.renderer";
import { useWorkspaceEvent } from "renderer/hooks/host-service/useWorkspaceEvent";
import { useWorkspaceTerminalSessions } from "renderer/hooks/host-service/useWorkspaceTerminalSessions";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { useDebouncedValue } from "renderer/hooks/useDebouncedValue";
import { useParadevShell } from "renderer/hooks/useParadevShell";
import {
	usePagePolicy,
	usePullRequestLinkPolicy,
} from "renderer/lib/clickPolicy";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import {
	type OpenPullRequestPane,
	openPullRequestLink,
} from "renderer/lib/github/openPullRequestLink";
import { clearTerminalBackgroundMarker } from "renderer/lib/terminal/terminal-background-intents";
import { electronTrpcClient } from "renderer/lib/trpc-client";
import { WORKSPACE_SIDEBAR_ATTRIBUTE } from "renderer/routes/_authenticated/_dashboard/components/WorkspaceSidebarPanel";
import { usePageFavorites } from "renderer/routes/_authenticated/_dashboard/hooks/usePageFavorites";
import { usePagesList } from "renderer/routes/_authenticated/_dashboard/hooks/usePagesList";
import { PullRequestMergeFlowDialog } from "renderer/routes/_authenticated/_dashboard/pull-requests/components/PullRequestMergeFlowDialog";
import { PullRequestStackPosition } from "renderer/routes/_authenticated/_dashboard/pull-requests/components/PullRequestStackPosition";
import { usePullRequestMergeFlow } from "renderer/routes/_authenticated/_dashboard/pull-requests/hooks/usePullRequestMergeFlow";
import type { PullRequestTarget } from "renderer/routes/_authenticated/_dashboard/pull-requests/utils/pullRequestClient";
import { pagesListInput } from "renderer/routes/_authenticated/_dashboard/utils/pagesListInput";
import { useWorkspace } from "renderer/routes/_authenticated/_dashboard/workspace/providers/WorkspaceProvider";
import { AsciiSpinner } from "renderer/screens/main/components/AsciiSpinner";
import { PRIcon } from "renderer/screens/main/components/PRIcon";
import type { StoreApi } from "zustand/vanilla";
import type { CreateNewAgentSession } from "../../hooks/useAgentSessionLauncher";
import {
	useOpenStackLayer,
	usePendingStackLayer,
} from "../../hooks/useOpenStackLayer";
import { usePRFlowState } from "../../hooks/usePRFlowState";
import { usePullRequestActions } from "../../hooks/usePullRequestActions";
import { useShipActions } from "../../hooks/useShipActions";
import { useRightPaneLinkTarget } from "../../providers/RightPaneLinkTargetProvider";
import { useWorkspaceGitStatus } from "../../providers/WorkspaceGitStatusProvider";
import { useShipFormIntent } from "../../state/shipFormIntent";
import type { PagePaneData, PaneViewerData } from "../../types";
import {
	BACKGROUND_TERMINAL_ATTACHMENT_DEBOUNCE_MS,
	getAttachedTerminalIdsKey,
	getBackgroundTerminalRefetchInterval,
	getBackgroundTerminalSessions,
	getTabbedTerminalIds,
	parseAttachedTerminalIdsKey,
} from "../../utils/backgroundTerminals";
import { changesPillStats } from "../../utils/changesPillStats";
import {
	getClosingTerminalIdsKey,
	subscribeClosingTerminals,
} from "../../utils/closingTerminals";
import type { AgentWork } from "../../utils/collectAgentWork";
import { computeChecksRollup } from "../../utils/computeChecksStatus";
import { focusOrAddTerminalPane } from "../../utils/focusTerminalPane";
import { getShipMenuActions } from "../../utils/getShipMenuActions";
import { openPagePaneInStore } from "../../utils/openPagePaneInStore";
import { AgentWorkRow } from "../AgentWorkRow";
import { ChangesStats } from "../ChangesStats";
import { CommitForm } from "../CommitForm";
import { CreatePrForm } from "../CreatePrForm";
import { NewPageComposer } from "../NewPageComposer";
import { PRStatusIndicators } from "../PRStatusIndicators";
import { ActivityMenuHeader } from "./components/ActivityMenuHeader";
import { AnimatedHeight } from "./components/AnimatedHeight";
import { BackgroundWorkRow } from "./components/BackgroundWorkRow";
import { ChangesMenuRow } from "./components/ChangesMenuRow";
import { FinishedSubagentRow } from "./components/FinishedSubagentRow";
import { MenuGroup } from "./components/MenuGroup";
import { PagesMenuRow } from "./components/PagesMenuRow";
import {
	type PullRequestEntry,
	PullRequestRow,
} from "./components/PullRequestRow";
import { ShipActionsMenu, type ShipView } from "./components/ShipActionsMenu";
import { StackLayerRows } from "./components/StackLayerRows";
import {
	PANEL_EXIT_MS,
	PANEL_MAX_HEIGHT_PX,
	VIEW_ENTER_CLASSNAME,
} from "./constants";
import { useActivityPanelVisibility } from "./hooks/useActivityPanelVisibility";
import { useAgentWork } from "./hooks/useAgentWork";
import { useAgentWorkActions } from "./hooks/useAgentWorkActions";
import { useWorkspacePullRequests } from "./hooks/useWorkspacePullRequests";
import { useActivityPanelStore } from "./stores/activityPanelStore";
import {
	usePagesMenuSeenAt,
	usePagesMenuSeenStore,
} from "./stores/pagesMenuSeenStore";
import {
	type BackgroundWork,
	collectBackgroundWork,
} from "./utils/collectBackgroundWork";
import { paneSourceTitle } from "./utils/paneSourceTitle";
import {
	pullRequestDisplayState,
	showsChecks,
} from "./utils/pullRequestDisplayState";
import { type MenuPage, selectMenuPages } from "./utils/selectMenuPages";

const MENU_PAGE_LIMIT = 200;
const CLOCK_TICK_MS = 1000;

const CAPSULE_BUTTON_CLASS =
	"relative flex h-full items-center gap-1.5 px-2 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

const SHELL_SEGMENT_CLASS =
	"relative shrink-0 gap-1.5 px-2 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

interface WorkspaceActivityMenuProps {
	workspaceId: string;
	store: StoreApi<WorkspaceStore<PaneViewerData>>;
	linkedStores: readonly StoreApi<WorkspaceStore<PaneViewerData>>[];
	isLayoutReady: boolean;
	onOpenPage: (page: PagePaneData, placement: "split" | "tab") => void;
	onCreateNewAgentSession: CreateNewAgentSession;
	onFocusAgentTerminal: (terminalId: string) => void;
	onOpenPullRequest: OpenPullRequestPane;
	changes?: { isOpen: boolean; onToggle: () => void };
}

export function WorkspaceActivityMenu({
	workspaceId,
	store,
	linkedStores,
	isLayoutReady,
	onOpenPage,
	onCreateNewAgentSession,
	onFocusAgentTerminal,
	onOpenPullRequest,
	changes,
}: WorkspaceActivityMenuProps) {
	const { t } = useLingui();
	const isParadevShell = useParadevShell();
	const paneAreaStyle = changes != null;
	const { favoritePageIds } = usePageFavorites();
	const gitStatus = useWorkspaceGitStatus();
	const changesStats = useMemo(
		() => (gitStatus.data ? changesPillStats(gitStatus.data) : null),
		[gitStatus.data],
	);
	const triggerChangesStats =
		paneAreaStyle && changesStats && changesStats.fileCount > 0
			? changesStats
			: null;
	const { workspace: currentWorkspace } = useWorkspace();
	const [shipView, setShipView] = useState<ShipView | null>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const anchorNode = useActivityPanelStore(
		(state) => state.anchorNodes[workspaceId],
	);
	const asideNode = useActivityPanelStore(
		(state) => state.asideNodes[workspaceId],
	);
	const fits = useActivityPanelStore(
		(state) => state.fits[workspaceId] === true,
	);
	const { hidden, setHidden } = useActivityPanelVisibility(workspaceId);
	const subagentsCollapsed = useActivityPanelStore(
		(state) => state.subagentsCollapsed[workspaceId] === true,
	);
	const setSubagentsCollapsed = useActivityPanelStore(
		(state) => state.setSubagentsCollapsed,
	);
	const popoverOpen = useActivityPanelStore(
		(state) => state.floatingOpen[workspaceId] === true,
	);
	const setFloatingOpen = useActivityPanelStore(
		(state) => state.setFloatingOpen,
	);
	const docked = fits && !hidden;
	const floating = popoverOpen && !fits;
	const open = docked || floating;
	const [dockedMounted, setDockedMounted] = useState(docked);
	if (docked && !dockedMounted) setDockedMounted(true);
	useEffect(() => {
		if (docked) return;
		const timer = setTimeout(() => setDockedMounted(false), PANEL_EXIT_MS);
		return () => clearTimeout(timer);
	}, [docked]);
	const panelId = `workspace-activity-${workspaceId}`;
	const newPageStatusId = useId();
	const {
		flowState,
		sync: branchSync,
		onRetry: refreshFlowState,
	} = usePRFlowState(workspaceId, {
		enabled: paneAreaStyle,
	});
	const currentPr =
		flowState.kind === "pr-exists" ||
		flowState.kind === "busy" ||
		flowState.kind === "error"
			? flowState.pr
			: null;
	const currentPrState = currentPr ? pullRequestDisplayState(currentPr) : null;
	const currentPrChecks = useMemo(
		() => (currentPr ? computeChecksRollup(currentPr.checks) : null),
		[currentPr],
	);
	const shipActions = useShipActions({
		workspaceId,
		onRefresh: refreshFlowState,
		isPrFormOpen: shipView === "pr",
		enabled: paneAreaStyle && open,
		onCommitted: () => setShipView(null),
		onPrCreated: () => setShipView(null),
	});
	const shipMenu = getShipMenuActions({
		flowState,
		sync: branchSync,
		workspaceCanCreatePr: shipActions.canCreatePr,
		commitsLoaded: shipActions.commitsLoaded,
	});

	const shipMenuProps = {
		canCommit: shipMenu.canCommit,
		canPush: shipMenu.canPush,
		hasCommitsAhead: shipActions.hasCommitsAhead,
		isBusy: shipActions.isShipping || shipActions.isCommitting,
		onOpenView: (view: ShipView) => {
			if (view === "pr") shipActions.seedPrTitle();
			setShipView(view);
		},
		onPush: shipActions.push,
		onNoCommitsAhead: () =>
			toast.info(
				t({
					message: "No commits to open a pull request from",
				}),
			),
	};
	const organizationId = useActiveOrganizationId();
	const currentPrTarget: PullRequestTarget | null = currentPr
		? {
				organizationId,
				repoFullName: `${currentPr.repoOwner}/${currentPr.repoName}`,
				prNumber: currentPr.number,
			}
		: null;
	const prActions = usePullRequestActions({
		workspaceId,
		target: currentPrTarget,
		onRefresh: refreshFlowState,
	});
	const refreshWorkspacePullRequest =
		workspaceTrpc.pullRequests.refreshByWorkspaces.useMutation();
	const mergeFlow = usePullRequestMergeFlow({
		target: currentPrTarget,
		onMerged: async () => {
			try {
				await refreshWorkspacePullRequest.mutateAsync({
					workspaceIds: [workspaceId],
				});
			} catch (error) {
				console.warn("Failed to refresh PR state after merge", error);
			}
			refreshFlowState();
		},
	});

	const openStackLayer = useOpenStackLayer(onOpenPullRequest, {
		onSwitched: refreshFlowState,
		layers: mergeFlow.stack?.layers,
	});
	const stackSwitch = usePendingStackLayer(
		workspaceId,
		currentPr?.number ?? null,
	);
	const pendingLayer = stackSwitch?.layer ?? null;

	const pagePolicy = usePagePolicy("4-tier");
	const rightPane = useRightPaneLinkTarget();
	const utils = cloudTrpc.useUtils();
	const seenAt = usePagesMenuSeenAt(workspaceId);
	const markSeen = usePagesMenuSeenStore((state) => state.markSeen);

	const [composing, setComposing] = useState(false);
	const [now, setNow] = useState(() => Date.now());
	const [stopping, setStopping] = useState<ReadonlySet<string>>(new Set());
	const [pendingWork, setPendingWork] = useState<ReadonlySet<string>>(
		new Set(),
	);

	const terminalUtils = workspaceTrpc.useUtils();
	const killTerminal = workspaceTrpc.terminal.killSession.useMutation();
	const subscribeAttachedStores = useCallback(
		(onChange: () => void) => {
			const unsubscribes = [store, ...linkedStores].map((paneStore) =>
				paneStore.subscribe(onChange),
			);
			return () => {
				for (const unsubscribe of unsubscribes) unsubscribe();
			};
		},
		[store, linkedStores],
	);
	const getAttachedSnapshot = useCallback(
		() =>
			getAttachedTerminalIdsKey(
				[store, ...linkedStores].flatMap(
					(paneStore) => paneStore.getState().tabs,
				),
			),
		[store, linkedStores],
	);
	const attachedTerminalIdsKey = useSyncExternalStore(
		subscribeAttachedStores,
		getAttachedSnapshot,
		getAttachedSnapshot,
	);
	const terminalSessionsQuery = useWorkspaceTerminalSessions(workspaceId, {
		refetchInterval: getBackgroundTerminalRefetchInterval(open),
		refetchOnWindowFocus: open,
		staleTime: open ? 1_000 : 5_000,
	});
	const settledAttachedTerminalIdsKey = useDebouncedValue(
		attachedTerminalIdsKey,
		BACKGROUND_TERMINAL_ATTACHMENT_DEBOUNCE_MS,
	);
	const closingTerminalIdsKey = useSyncExternalStore(
		subscribeClosingTerminals,
		getClosingTerminalIdsKey,
		getClosingTerminalIdsKey,
	);
	const detachedTerminals = useMemo(
		() =>
			isLayoutReady
				? getBackgroundTerminalSessions(
						terminalSessionsQuery.data?.sessions ?? [],
						[
							...getTabbedTerminalIds(
								attachedTerminalIdsKey,
								settledAttachedTerminalIdsKey,
							),
							...parseAttachedTerminalIdsKey(closingTerminalIdsKey),
						],
					)
				: [],
		[
			isLayoutReady,
			terminalSessionsQuery.data?.sessions,
			settledAttachedTerminalIdsKey,
			attachedTerminalIdsKey,
			closingTerminalIdsKey,
		],
	);
	const processes = useMemo(
		() => collectBackgroundWork(detachedTerminals),
		[detachedTerminals],
	);
	const agentWork = useAgentWork(workspaceId);
	const stackLayerNumbers = new Set(
		mergeFlow.stack?.layers
			.filter((layer) => layer.number !== currentPr?.number)
			.map((layer) => layer.number) ?? [],
	);
	const linkedPullRequests = useWorkspacePullRequests(workspaceId, {
		enabled: open,
	}).filter(
		(pullRequest) =>
			!(
				currentPr &&
				pullRequest.repoOwner === currentPr.repoOwner &&
				pullRequest.repoName === currentPr.repoName &&
				stackLayerNumbers.has(pullRequest.number)
			),
	);
	const pullRequests: PullRequestEntry[] =
		changes &&
		currentPr &&
		!linkedPullRequests.some(
			(pullRequest) =>
				pullRequest.number === currentPr.number &&
				pullRequest.repoOwner === currentPr.repoOwner &&
				pullRequest.repoName === currentPr.repoName,
		)
			? [
					{
						repoOwner: currentPr.repoOwner,
						repoName: currentPr.repoName,
						number: currentPr.number,
						url: currentPr.url,
						title: currentPr.title,
						state: currentPr.state,
						isDraft: currentPr.isDraft,
						headBranch: currentPr.headRefName,
						checksStatus: currentPrChecks?.overall ?? "none",
					},
					...linkedPullRequests,
				]
			: linkedPullRequests;
	const pullRequestLinkPolicy = usePullRequestLinkPolicy();
	const isCurrentPullRequest = (pullRequest: PullRequestEntry) =>
		changes !== undefined &&
		currentPr !== null &&
		pullRequest.number === currentPr.number &&
		pullRequest.repoOwner === currentPr.repoOwner &&
		pullRequest.repoName === currentPr.repoName;
	const pullRequestRow = (pullRequest: PullRequestEntry) => {
		const stack =
			isCurrentPullRequest(pullRequest) && mergeFlow.stack
				? mergeFlow.stack
				: null;
		return (
			<div
				key={`${pullRequest.repoOwner}/${pullRequest.repoName}#${pullRequest.number}`}
			>
				<PullRequestRow
					pullRequest={pullRequest}
					stack={
						stack
							? { position: stack.currentPosition, size: stack.layers.length }
							: null
					}
					menu={
						isCurrentPullRequest(pullRequest) && currentPr ? (
							<ShipActionsMenu
								canCreatePr={false}
								{...shipMenuProps}
								pullRequest={{
									target: currentPrTarget,
									flow: mergeFlow,
									canMarkReady: currentPrState === "draft",
									canMerge: currentPr.state === "open" && !currentPr.isDraft,
									isQueued:
										currentPr.state === "queued" || mergeFlow.queued !== null,
									isMarkingReady: prActions.isMarkingReady,
									isMerging: prActions.isMerging,
									onMarkReady: prActions.markReady,
									onMerge: prActions.merge,
								}}
							/>
						) : undefined
					}
					onOpen={(target, event) =>
						openPullRequestLink(
							target.url,
							pullRequestLinkPolicy.getAction(event),
							onOpenPullRequest,
						)
					}
				/>
				{stack ? (
					<StackLayerRows
						layers={stack.layers.filter(
							(layer) => layer.number !== pullRequest.number,
						)}
						pendingNumber={
							stackSwitch?.isCheckingOut ? stackSwitch.layer.number : null
						}
						onSelect={(layer) => {
							openStackLayer(layer);
							if (!fits) setFloating(false);
						}}
					/>
				) : null}
			</div>
		);
	};
	const paneStores = useMemo(
		() => [store, ...linkedStores],
		[store, linkedStores],
	);
	const agentActions = useAgentWorkActions(paneStores);
	const runningCount =
		processes.length + agentWork.subagents.length + agentWork.shells.length;
	const sourceOf = (terminalId: string) =>
		paneSourceTitle(
			paneStores.map((paneStore) => paneStore.getState()),
			terminalId,
		);

	useEffect(() => {
		if (!open || runningCount === 0) return;
		setNow(Date.now());
		const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
		return () => clearInterval(timer);
	}, [open, runningCount]);

	// This menu orders by publish time, not creation time, so it takes one
	// large batch rather than the grid's scroll-sized one. Built once because
	// `invalidate` matches a cached query by its input — a different `limit`
	// here than below and neither a publish nor opening the menu would refresh.
	const workspaceFilter = useMemo(
		() => ({ workspaceId, limit: MENU_PAGE_LIMIT }),
		[workspaceId],
	);
	const workspaceListInput = useMemo(
		() => pagesListInput(workspaceFilter),
		[workspaceFilter],
	);
	const workspacePagesQuery = usePagesList(workspaceFilter, {
		staleTime: 60_000,
	});
	// Only the pins, by id — this menu never needed the rest of the org.
	const pinnedPagesQuery = usePagesList(
		{ ids: favoritePageIds, limit: MENU_PAGE_LIMIT },
		{
			enabled: open && !paneAreaStyle && favoritePageIds.length > 0,
			staleTime: 60_000,
		},
	);

	// A publish from this workspace registers its agent as the page's watcher.
	useWorkspaceEvent(
		"page-watch:changed",
		workspaceId,
		useCallback(() => {
			void utils.page.listPaginated.invalidate(workspaceListInput);
		}, [utils, workspaceListInput]),
	);

	const { workspace, pinned, hasNew } = useMemo(
		() =>
			selectMenuPages({
				workspacePages: workspacePagesQuery.items,
				orgPages: paneAreaStyle ? [] : pinnedPagesQuery.items,
				favoritePageIds: paneAreaStyle ? [] : favoritePageIds,
				seenAt,
			}),
		[
			workspacePagesQuery.items,
			pinnedPagesQuery.items,
			favoritePageIds,
			paneAreaStyle,
			seenAt,
		],
	);

	const newestPublishedAt = workspace[0]?.publishedAtMs ?? 0;
	useEffect(() => {
		if (open) markSeen(workspaceId, newestPublishedAt);
	}, [open, workspaceId, newestPublishedAt, markSeen]);

	useEffect(() => {
		if (fits) setFloatingOpen(workspaceId, false);
	}, [fits, workspaceId, setFloatingOpen]);

	const setFloating = (next: boolean) => {
		setFloatingOpen(workspaceId, next);
		if (next) {
			void utils.page.listPaginated.invalidate(workspaceListInput);
			return;
		}
		setComposing(false);
		setShipView(null);
	};

	const shortcut =
		changes && currentPr && currentPrState
			? "pullRequest"
			: changes && triggerChangesStats
				? "changes"
				: null;
	const onTriggerClick = () => {
		if (fits) {
			setHidden(!hidden);
			return;
		}
		setFloating(!popoverOpen);
	};

	const hidePanel = () => {
		triggerRef.current?.focus();
		if (fits) setHidden(true);
		else setFloating(false);
	};

	const pendingShipForm = useShipFormIntent((state) => state.intent);
	const canCommit = shipMenu.canCommit;
	const canCreatePr = shipActions.canCreatePr;
	useEffect(() => {
		if (!paneAreaStyle || pendingShipForm?.workspaceId !== workspaceId) return;
		const requested = useShipFormIntent.getState().consume(workspaceId);
		if (!requested) return;
		if (requested === "commit" ? !canCommit : !canCreatePr) return;
		setComposing(false);
		if (fits) setHidden(false);
		else setFloatingOpen(workspaceId, true);
		setShipView(requested);
	}, [
		paneAreaStyle,
		pendingShipForm,
		workspaceId,
		canCommit,
		canCreatePr,
		fits,
		setHidden,
		setFloatingOpen,
	]);

	const handleOpenPage = (page: MenuPage, event: MouseEvent) => {
		const action = pagePolicy.getAction(event) ?? "pane";
		if (action === "external") {
			const url = new URL(
				`/page/${encodeURIComponent(page.slug)}`,
				env.NEXT_PUBLIC_WEB_URL,
			).toString();
			electronTrpcClient.external.openUrl.mutate(url).catch((error) => {
				console.error(
					"[WorkspaceActivityMenu] Failed to open page:",
					url,
					error,
				);
			});
			return;
		}
		const pageData = { pageId: page.id, slug: page.slug, title: page.title };
		if (rightPane && action !== "newTab") {
			rightPane.reveal();
			openPagePaneInStore(rightPane.store, pageData, "tab");
			return;
		}
		onOpenPage(pageData, action === "newTab" ? "tab" : "split");
	};

	const handleOpenWork = (work: BackgroundWork) => {
		clearTerminalBackgroundMarker(workspaceId, work.terminalId);
		focusOrAddTerminalPane(store, work.terminalId);
		void terminalUtils.terminal.list.invalidate({ workspaceId });
	};

	const handleStopWork = (work: BackgroundWork) => {
		setStopping((current) => new Set(current).add(work.key));
		const release = () =>
			setStopping((current) => {
				const next = new Set(current);
				next.delete(work.key);
				return next;
			});
		void killTerminal
			.mutateAsync({ terminalId: work.terminalId, workspaceId })
			.then(() => {
				clearTerminalBackgroundMarker(workspaceId, work.terminalId);
				void terminalUtils.terminal.list.invalidate({ workspaceId });
			})
			.catch((error: unknown) => {
				console.warn("[WorkspaceActivityMenu] could not stop task", error);
				toast.error(t({ message: "Couldn't stop the background task" }));
			})
			.finally(release);
	};

	const workRows = (items: BackgroundWork[]) =>
		items.map((work) => (
			<BackgroundWorkRow
				key={work.key}
				work={work}
				now={now}
				stopping={stopping.has(work.key)}
				onOpen={handleOpenWork}
				onStop={handleStopWork}
			/>
		));

	const runPending = (
		work: AgentWork,
		run: (work: AgentWork) => Promise<void>,
	) => {
		setPendingWork((current) => new Set(current).add(work.key));
		void run(work).finally(() =>
			setPendingWork((current) => {
				const next = new Set(current);
				next.delete(work.key);
				return next;
			}),
		);
	};

	const agentRows = (items: AgentWork[]) =>
		items.map((work) => (
			<AgentWorkRow
				key={work.key}
				work={work}
				source={sourceOf(work.terminalId)}
				now={now}
				onOpen={(target) =>
					agentActions.open(target, { subagent: target.kind === "subagent" })
				}
				pending={pendingWork.has(work.key)}
				onStop={(target) => runPending(target, agentActions.stop)}
				onMoveToBackground={(target) =>
					runPending(target, agentActions.moveToBackground)
				}
			/>
		));

	const emptyRow = (message: ReactNode) => (
		<div className="px-2 py-1.5 text-xs text-muted-foreground/70">
			{message}
		</div>
	);

	const renderPanel = (variant: "docked" | "floating") => (
		// biome-ignore lint/a11y/noStaticElementInteractions: arrow keys move between the panel's buttons
		<div
			className="pointer-events-auto flex flex-col overflow-y-auto rounded-xl border border-border/60 bg-popover p-1 text-popover-foreground shadow-sm"
			style={{
				maxHeight:
					variant === "floating"
						? `min(${PANEL_MAX_HEIGHT_PX}px, var(--radix-popover-content-available-height))`
						: `min(${PANEL_MAX_HEIGHT_PX}px, 100%)`,
			}}
			id={(variant === "docked") === docked ? panelId : undefined}
			data-activity-panel
			onKeyDown={(event) => {
				if (!event.currentTarget.contains(event.target as Node)) return;
				if (event.key === "Escape") {
					if (!shipView && !composing) return;
					event.preventDefault();
					event.stopPropagation();
					if (shipView) setShipView(null);
					else setComposing(false);
					return;
				}
				if (composing || shipView) return;
				if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
				const items = [
					...event.currentTarget.querySelectorAll<HTMLElement>(
						"button:not([disabled])",
					),
				];
				if (items.length === 0) return;
				event.preventDefault();
				const index = items.indexOf(document.activeElement as HTMLElement);
				const step = event.key === "ArrowDown" ? 1 : -1;
				items[(index + step + items.length) % items.length]?.focus();
			}}
		>
			<AnimatedHeight>
				{composing ? (
					<div key="composing" className={VIEW_ENTER_CLASSNAME}>
						<button
							type="button"
							onClick={() => setComposing(false)}
							className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:bg-accent"
						>
							<ArrowLeft className="size-3.5 shrink-0" />
							<Trans>New page</Trans>
						</button>
						<NewPageComposer
							workspaceId={workspaceId}
							onSent={() => setComposing(false)}
							onCreateNewAgentSession={onCreateNewAgentSession}
							onFocusAgentTerminal={onFocusAgentTerminal}
						/>
					</div>
				) : shipView ? (
					<div key="ship" className={VIEW_ENTER_CLASSNAME}>
						<button
							type="button"
							onClick={() => setShipView(null)}
							className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:bg-accent"
						>
							<ArrowLeft className="size-3.5 shrink-0" />
							{shipView === "commit" ? (
								<Trans>Commit</Trans>
							) : (
								<Trans>Create PR</Trans>
							)}
						</button>
						<div className="p-1">
							{shipView === "commit" ? (
								<CommitForm actions={shipActions} />
							) : (
								<CreatePrForm actions={shipActions} />
							)}
						</div>
					</div>
				) : (
					<div
						key="list"
						className={cn("divide-y divide-border", VIEW_ENTER_CLASSNAME)}
					>
						<section className="py-1">
							<ActivityMenuHeader
								title={currentWorkspace.name}
								onHide={hidePanel}
								shipActions={
									changes && !currentPr
										? { canCreatePr: shipMenu.canCreatePr, ...shipMenuProps }
										: undefined
								}
							/>
							{changes && !currentPr && (
								<ChangesMenuRow
									stats={changesStats}
									isOpen={changes.isOpen}
									onToggle={changes.onToggle}
								/>
							)}
						</section>
						{pullRequests.length > 0 && (
							<MenuGroup
								title={<Trans>Pull requests</Trans>}
								count={pullRequests.length}
							>
								<div>{pullRequests.map(pullRequestRow)}</div>
							</MenuGroup>
						)}
						{agentWork.subagents.length + agentWork.finished.length > 0 && (
							<MenuGroup
								title={<Trans>Subagents</Trans>}
								count={agentWork.subagents.length}
								collapse={
									agentWork.finished.length > 0
										? {
												collapsed: subagentsCollapsed,
												onChange: (collapsed) =>
													setSubagentsCollapsed(workspaceId, collapsed),
											}
										: undefined
								}
								pinned={agentRows(agentWork.subagents)}
							>
								{agentWork.finished.map((entry) => (
									<FinishedSubagentRow
										key={entry.key}
										entry={entry}
										source={sourceOf(entry.terminalId)}
										onOpen={(target) =>
											agentActions.open(target, { subagent: true })
										}
									/>
								))}
							</MenuGroup>
						)}
						{processes.length + agentWork.shells.length > 0 && (
							<MenuGroup
								title={<Trans>Background processes</Trans>}
								count={processes.length + agentWork.shells.length}
							>
								<div>
									{agentRows(agentWork.shells)}
									{workRows(processes)}
								</div>
							</MenuGroup>
						)}
						<MenuGroup
							title={<Trans>Pages</Trans>}
							addLabel={t({ message: "New page" })}
							onAdd={() => setComposing(true)}
						>
							<div>
								{workspace.length > 0
									? workspace.map((page) => (
											<PagesMenuRow
												key={page.id}
												page={page}
												onOpen={handleOpenPage}
											/>
										))
									: emptyRow(<Trans>No pages yet</Trans>)}
							</div>
						</MenuGroup>
						{pinned.length > 0 && (
							<MenuGroup title={<Trans>Pinned</Trans>}>
								<div>
									{pinned.map((page) => (
										<PagesMenuRow
											key={page.id}
											page={page}
											onOpen={handleOpenPage}
										/>
									))}
								</div>
							</MenuGroup>
						)}
					</div>
				)}
			</AnimatedHeight>
		</div>
	);

	return (
		<Popover open={floating} onOpenChange={setFloating}>
			<PopoverAnchor
				virtualRef={{ current: anchorNode ?? triggerRef.current }}
			/>
			<div
				className={cn(
					"no-drag flex h-7 shrink-0",
					isParadevShell
						? "items-center gap-0.5"
						: cn(
								"items-stretch rounded-md border text-xs font-medium",
								shortcut
									? "border-border/60 bg-muted/30"
									: open
										? "border-foreground/30"
										: "border-border/60",
							),
				)}
			>
				<Tooltip disableHoverableContent>
					<TooltipTrigger asChild>
						<button
							ref={triggerRef}
							type="button"
							onClick={onTriggerClick}
							aria-label={t({ message: "Workspace activity" })}
							aria-expanded={open}
							aria-controls={open ? panelId : undefined}
							aria-describedby={hasNew ? newPageStatusId : undefined}
							className={
								isParadevShell
									? cn(headerTabClassName(open), SHELL_SEGMENT_CLASS)
									: cn(
											CAPSULE_BUTTON_CLASS,
											shortcut ? "rounded-l-[5px]" : "rounded-[5px]",
											open
												? "bg-foreground/15 text-foreground hover:bg-foreground/20"
												: cn(
														"text-muted-foreground/80 hover:bg-muted/60 hover:text-foreground",
														!shortcut && "bg-muted/30",
													),
										)
							}
						>
							<ListTree className="size-3.5 shrink-0" />
							{runningCount > 0 ? (
								<>
									<span className="size-1.5 shrink-0 animate-pulse rounded-full bg-emerald-500" />
									<span className="tabular-nums">{runningCount}</span>
								</>
							) : (
								!paneAreaStyle &&
								workspace.length > 0 && (
									<span className="tabular-nums">{workspace.length}</span>
								)
							)}
							{hasNew && (
								<>
									<span
										aria-hidden="true"
										className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-blue-500"
									/>
									<span id={newPageStatusId} className="sr-only">
										<Trans context="badge on a page published since the menu was last opened">
											New
										</Trans>
									</span>
								</>
							)}
						</button>
					</TooltipTrigger>
					<TooltipContent side="bottom">
						{open ? (
							<Trans>Hide workspace activity</Trans>
						) : (
							<Trans>Show workspace activity</Trans>
						)}
					</TooltipContent>
				</Tooltip>
				{shortcut === "pullRequest" && currentPr && currentPrState ? (
					<Tooltip disableHoverableContent>
						<TooltipTrigger asChild>
							<button
								type="button"
								disabled={pendingLayer !== null}
								onClick={() =>
									onOpenPullRequest({
										repoFullName: `${currentPr.repoOwner}/${currentPr.repoName}`,
										number: currentPr.number,
									})
								}
								aria-label={t({
									message: `Open pull request #${currentPr.number}`,
								})}
								className={
									isParadevShell
										? cn(headerTabClassName(false), SHELL_SEGMENT_CLASS)
										: cn(
												CAPSULE_BUTTON_CLASS,
												"rounded-r-[5px] border-l border-border/60 text-muted-foreground/80 hover:bg-muted/60 hover:text-foreground",
											)
								}
							>
								{pendingLayer ? (
									<span className="flex size-3.5 shrink-0 items-center justify-center">
										<AsciiSpinner className="text-base leading-none" />
									</span>
								) : (
									<PRIcon
										state={currentPrState}
										className="size-3.5 shrink-0"
									/>
								)}
								<span className="tabular-nums">
									#{pendingLayer?.number ?? currentPr.number}
								</span>
								{mergeFlow.stack ? (
									<PullRequestStackPosition
										position={
											pendingLayer?.position ?? mergeFlow.stack.currentPosition
										}
										size={mergeFlow.stack.layers.length}
									/>
								) : null}
								{!pendingLayer &&
									currentPrChecks &&
									showsChecks(currentPrState) && (
										<PRStatusIndicators checks={currentPrChecks} />
									)}
							</button>
						</TooltipTrigger>
						<TooltipContent side="bottom">
							{t({ message: `Open pull request #${currentPr.number}` })}
						</TooltipContent>
					</Tooltip>
				) : shortcut === "changes" && changes && triggerChangesStats ? (
					<Tooltip disableHoverableContent>
						<TooltipTrigger asChild>
							<button
								type="button"
								onClick={changes.onToggle}
								aria-label={t({ message: "Changes" })}
								aria-pressed={changes.isOpen}
								className={
									isParadevShell
										? cn(
												headerTabClassName(changes.isOpen),
												SHELL_SEGMENT_CLASS,
											)
										: cn(
												CAPSULE_BUTTON_CLASS,
												"rounded-r-[5px] border-l border-border/60",
												changes.isOpen
													? "bg-foreground/15 text-foreground hover:bg-foreground/20"
													: "text-muted-foreground/80 hover:bg-muted/60 hover:text-foreground",
											)
								}
							>
								<GitCompareArrows className="size-3.5 shrink-0" />
								<span className="flex items-center gap-1">
									<ChangesStats stats={triggerChangesStats} />
								</span>
							</button>
						</TooltipTrigger>
						<TooltipContent side="bottom">
							<Trans>Changes</Trans>
						</TooltipContent>
					</Tooltip>
				) : null}
			</div>
			<PopoverContent
				align="end"
				sideOffset={0}
				className="w-80 border-0 bg-transparent p-0 shadow-none duration-[240ms] ease-[cubic-bezier(0.23,1,0.32,1)] data-[state=closed]:duration-150 data-[state=closed]:ease-[cubic-bezier(0.4,0,1,1)] data-[side=bottom]:slide-in-from-top-1 motion-reduce:animate-none"
				onEscapeKeyDown={(event) => {
					if (shipView || composing) event.preventDefault();
				}}
				onInteractOutside={(event) => {
					const target = event.target as Element;
					if (
						triggerRef.current?.contains(target) ||
						target.closest?.(`[${WORKSPACE_SIDEBAR_ATTRIBUTE}]`)
					)
						event.preventDefault();
				}}
			>
				{renderPanel("floating")}
			</PopoverContent>
			{asideNode &&
				dockedMounted &&
				createPortal(renderPanel("docked"), asideNode)}
			{currentPr ? (
				<PullRequestMergeFlowDialog
					flow={mergeFlow}
					prNumber={currentPr.number}
				/>
			) : null}
		</Popover>
	);
}
