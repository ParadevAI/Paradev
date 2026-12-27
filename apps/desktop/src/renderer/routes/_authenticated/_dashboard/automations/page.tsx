import {
	DndContext,
	type DragEndEvent,
	type DragOverEvent,
	DragOverlay,
	type DragStartEvent,
	MouseSensor,
	pointerWithin,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import { plural } from "@lingui/core/macro";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { i18n } from "@superset/i18n";
import { errorMessage } from "@superset/i18n/errors";
import { COMPANY } from "@superset/shared/constants";
import { describeSchedule } from "@superset/shared/rrule";
import type { RouterOutputs } from "@superset/trpc";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@superset/ui/alert-dialog";
import { Button } from "@superset/ui/button";
import { Checkbox } from "@superset/ui/checkbox";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@superset/ui/empty";
import { Input } from "@superset/ui/input";
import { Skeleton } from "@superset/ui/skeleton";
import { toast } from "@superset/ui/sonner";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@superset/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@superset/ui/tabs";
import { cn } from "@superset/ui/utils";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
	LuArchive,
	LuArrowUpRight,
	LuRotateCw,
	LuSearch,
	LuSearchX,
	LuTerminal,
	LuTriangleAlert,
	LuX,
} from "react-icons/lu";
import { GATED_FEATURES, usePaywall } from "renderer/components/Paywall";
import { useRecentProjects } from "renderer/hooks/host-projects/useRecentProjects";
import { useCreateAgentSession } from "renderer/hooks/useCreateAgentSession";
import { useNow } from "renderer/hooks/useNow";
import { apiTrpcClient } from "renderer/lib/api-trpc-client";
import { authClient } from "renderer/lib/auth-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { DATA_TABLE_HEAD_CELL } from "renderer/routes/_authenticated/_dashboard/components/DataTableHeader";
import { FeatureHeader } from "renderer/routes/_authenticated/_dashboard/components/FeatureHeader";
import { PageHeader } from "renderer/routes/_authenticated/_dashboard/components/PageHeader";
import {
	SortableHeader,
	type SortDirection,
} from "renderer/routes/_authenticated/_dashboard/components/SortableHeader";
import { useCreateAutomation } from "renderer/routes/_authenticated/_dashboard/hooks/useCreateAutomation";
import { useFailedAutomations } from "renderer/routes/_authenticated/_dashboard/hooks/useFailedAutomations";
import { useIsOrganizationOwner } from "renderer/routes/_authenticated/hooks/useIsOrganizationOwner";
import { AutomationBulkBar } from "./components/AutomationBulkBar";
import { AutomationDragPreview } from "./components/AutomationDragPreview";
import { AutomationGroupHeaderRow } from "./components/AutomationGroupHeaderRow";
import { AutomationRow } from "./components/AutomationRow";
import { AutomationStatCards } from "./components/AutomationStatCards";
import { AutomationsEmptyState } from "./components/AutomationsEmptyState";
import { HostOfflineRunDialog } from "./components/HostOfflineRunDialog";
import { useArchiveAutomations } from "./hooks/useArchiveAutomations";
import { useRowSelection } from "./hooks/useRowSelection";
import { useSetAutomationGroup } from "./hooks/useSetAutomationGroup";
import type { AutomationTemplate } from "./templates";
import {
	groupAutomations,
	listAutomationGroups,
} from "./utils/groupAutomations";
import { dispatchErrorCode, runErrorHelp } from "./utils/runErrorHelp";
import { RUN_STATUS_META } from "./utils/runStatus";
import { snapToCursor } from "./utils/snapToCursor";

export const Route = createFileRoute("/_authenticated/_dashboard/automations/")(
	{
		component: AutomationsPage,
	},
);

type Scope = "mine" | "team" | "archived";

type AutomationListItem = RouterOutputs["automation"]["list"][number];

type AutomationSortField = "name" | "owner" | "schedule" | "status" | "lastRun";

type LastRunSortMode = "time" | "result";

const LAST_RUN_SORT_CYCLE: {
	mode: LastRunSortMode;
	direction: SortDirection;
}[] = [
	{ mode: "time", direction: "desc" },
	{ mode: "time", direction: "asc" },
	{ mode: "result", direction: "asc" },
	{ mode: "result", direction: "desc" },
];

const UNGROUPED_KEY = "\u0000ungrouped";

// Seeds the "Create with AI" agent session. The skill is provisioned as
// paradev:automate; mentioning it by name loads it (it isn't in the chat
// slash-command allowlist).
const AUTOMATION_AGENT_PROMPT =
	"Help me create a Paradev automation. Use the paradev:automate skill if it's available, otherwise the `paradev` CLI (start with `paradev automations --help`). Ask me what the automation should do and what should fire it — a schedule, or an event like a Slack message, GitHub pull request, or Linear issue. Confirm that, the target project, and the agent, then create the automation and trigger a first run so we can review the result together.";

function AutomationsPage() {
	const { t } = useLingui();
	const { data: session } = authClient.useSession();
	const currentUserId = session?.user?.id;
	const isOrgOwner = useIsOrganizationOwner();

	const [scope, setScope] = useState<Scope>("mine");
	const [search, setSearch] = useState("");
	const [cliHintDismissed, setCliHintDismissed] = useState(false);
	const [pendingGroupDelete, setPendingGroupDelete] = useState<{
		group: string;
		ids: string[];
	} | null>(null);
	const [hostOfflineRun, setHostOfflineRun] = useState<{
		hostId: string | null;
	} | null>(null);
	const [retryingIds, setRetryingIds] = useState<Set<string>>(new Set());
	const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
		new Set(),
	);
	const { setGroup } = useSetAutomationGroup();
	const {
		archive: archiveAutomations,
		restore: restoreAutomations,
		confirmDelete: confirmDeleteAutomations,
		isPending: archivePending,
	} = useArchiveAutomations();

	const toggleGroupCollapsed = (key: string) =>
		setCollapsedGroups((prev) => {
			const next = new Set(prev);
			if (next.has(key)) next.delete(key);
			else next.add(key);
			return next;
		});

	const addRetrying = useCallback((ids: string[]) => {
		setRetryingIds((prev) => {
			const next = new Set(prev);
			for (const id of ids) next.add(id);
			return next;
		});
	}, []);
	const removeRetrying = useCallback((ids: string[]) => {
		setRetryingIds((prev) => {
			const next = new Set(prev);
			for (const id of ids) next.delete(id);
			return next;
		});
	}, []);

	const runNowMutation = useMutation({
		mutationFn: ({
			id,
		}: {
			id: string;
			name: string;
			targetHostId: string | null;
		}) => apiTrpcClient.automation.runNow.mutate({ id }),
		onMutate: ({ id }) => addRetrying([id]),
		onSettled: (_data, _error, { id }) => removeRetrying([id]),
		onSuccess: (_, { name }) =>
			toast.success(
				t({
					message: `Running "${name}" now`,
				}),
			),
		onError: (error, { targetHostId }) => {
			const code = dispatchErrorCode(error);
			if (code === "host_offline") {
				setHostOfflineRun({ hostId: targetHostId });
				return;
			}
			const help = runErrorHelp(code);
			if (help) {
				toast.error(i18n._(help));
				return;
			}
			toast.error(
				(error instanceof Error ? error.message : null) ??
					t({
						message: "Failed to trigger run",
					}),
			);
		},
	});

	const utils = cloudTrpc.useUtils();

	const setEnabledMutation = useMutation({
		mutationFn: ({
			id,
			enabled,
		}: {
			id: string;
			enabled: boolean;
			name: string;
		}) => apiTrpcClient.automation.setEnabled.mutate({ id, enabled }),
		onSuccess: (_, { id, enabled, name }) => {
			void utils.automation.list.invalidate();
			void utils.automation.get.invalidate({ id });
			toast.success(
				enabled
					? t({
							message: `"${name}" resumed`,
						})
					: t({
							message: `"${name}" paused`,
						}),
			);
		},
		onError: (error) =>
			toast.error(
				errorMessage(
					error,
					t({
						message: "Failed to update automation",
					}),
				),
			),
	});

	const bulkEnabledMutation = useMutation({
		mutationFn: async ({
			ids,
			enabled,
		}: {
			ids: string[];
			enabled: boolean;
		}) => {
			const results = await Promise.allSettled(
				ids.map((id) =>
					apiTrpcClient.automation.setEnabled.mutate({ id, enabled }),
				),
			);
			const failed = results.find((result) => result.status === "rejected");
			if (failed) throw failed.reason;
		},
		onSuccess: (_, { ids, enabled }) =>
			toast.success(
				enabled
					? t({
							message: plural(ids.length, {
								one: "# automation resumed",
								other: "# automations resumed",
							}),
						})
					: t({
							message: plural(ids.length, {
								one: "# automation paused",
								other: "# automations paused",
							}),
						}),
			),
		onError: (error) =>
			toast.error(
				errorMessage(error, t({ message: "Failed to update automation" })),
			),
		onSettled: (_data, _error, { ids }) => {
			void utils.automation.list.invalidate();
			for (const id of ids) void utils.automation.get.invalidate({ id });
		},
	});

	const {
		data: automations = [],
		isPending: automationsPending,
		isError: automationsFailed,
		error: automationsError,
		refetch: refetchAutomations,
	} = cloudTrpc.automation.list.useQuery(undefined, {
		refetchInterval: 60_000,
	});
	const archivedQuery = cloudTrpc.automation.list.useQuery(
		{ archived: true },
		{ refetchInterval: 60_000, staleTime: 30_000 },
	);
	const { data: archivedAutomations = [] } = archivedQuery;

	const { data: memberRows = [] } = cloudTrpc.organization.listMembers.useQuery(
		undefined,
		{},
	);
	const { lastRunById } = useFailedAutomations();
	const now = useNow(30_000);

	const recentProjects = useRecentProjects();

	const usersById = useMemo(
		() => new Map(memberRows.map((member) => [member.user.id, member.user])),
		[memberRows],
	);
	const projectsById = useMemo(
		() =>
			new Map(recentProjects.filter((p) => p != null).map((p) => [p.id, p])),
		[recentProjects],
	);

	const countsReady =
		!automationsPending && (!automationsFailed || automations.length > 0);
	const mineCount = useMemo(
		() =>
			currentUserId
				? automations.filter((a) => a.ownerUserId === currentUserId).length
				: 0,
		[automations, currentUserId],
	);
	const teamCount = automations.length - mineCount;

	const tabVisible = useMemo(() => {
		if (scope === "archived") return archivedAutomations;
		if (!currentUserId) return automations;
		return scope === "mine"
			? automations.filter((a) => a.ownerUserId === currentUserId)
			: automations.filter((a) => a.ownerUserId !== currentUserId);
	}, [automations, archivedAutomations, scope, currentUserId]);

	const visible = useMemo(() => {
		const query = search.trim().toLowerCase();
		if (!query) return tabVisible;
		return tabVisible.filter((a) => a.name.toLowerCase().includes(query));
	}, [tabVisible, search]);

	// Org-wide on purpose: the cards describe the org's automation health and
	// link into the org-wide All runs views, so the Mine/Team tabs only
	// filter the table.
	const {
		data: orgRunStats,
		isPending: statsPending,
		refetch: retryStats,
	} = cloudTrpc.automation.orgRunStats.useQuery(undefined, {
		staleTime: 30_000,
	});

	const [sortField, setSortField] = useState<AutomationSortField | null>(null);
	const [sortDirection, setSortDirection] = useState<SortDirection>("asc");

	const [lastRunSortMode, setLastRunSortMode] =
		useState<LastRunSortMode>("time");

	const handleSort = (field: AutomationSortField) => {
		if (field === "lastRun") {
			const current = LAST_RUN_SORT_CYCLE.findIndex(
				(step) =>
					sortField === "lastRun" &&
					step.mode === lastRunSortMode &&
					step.direction === sortDirection,
			);
			const next =
				LAST_RUN_SORT_CYCLE[(current + 1) % LAST_RUN_SORT_CYCLE.length];
			setSortField("lastRun");
			setLastRunSortMode(next.mode);
			setSortDirection(next.direction);
			return;
		}
		if (sortField === field) {
			setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
		} else {
			setSortField(field);
			setSortDirection("asc");
		}
	};

	const handleScopeChange = (value: string) => {
		if (!value) return;
		const next = value as Scope;
		setScope(next);
		clearSelection();
		// The Owner column only exists on the team tab; drop the sort with it.
		if (next === "mine" && sortField === "owner") setSortField(null);
	};

	const sortedVisible = useMemo(() => {
		if (!sortField) return visible;
		if (sortField === "lastRun") {
			// Never-run automations stay at the bottom in both directions.
			return [...visible].sort((a, b) => {
				const aRun = lastRunById.get(a.id);
				const bRun = lastRunById.get(b.id);
				if (!aRun || !bRun) return aRun === bRun ? 0 : aRun ? -1 : 1;
				if (lastRunSortMode === "time") {
					return sortDirection === "asc"
						? aRun.at - bRun.at
						: bRun.at - aRun.at;
				}
				const cmp =
					RUN_STATUS_META[aRun.status].sortRank -
					RUN_STATUS_META[bRun.status].sortRank;
				if (cmp !== 0) return sortDirection === "asc" ? cmp : -cmp;
				return bRun.at - aRun.at;
			});
		}
		const sortValue = (automation: AutomationListItem): string => {
			switch (sortField) {
				case "name":
					return automation.name;
				case "owner": {
					const owner = usersById.get(automation.ownerUserId);
					return owner?.name ?? owner?.email ?? "";
				}
				case "schedule":
					return automation.rrule
						? describeSchedule(automation.rrule)
						: automation.triggerCount > 0
							? "Event triggered"
							: "No triggers";
				case "status":
					return automation.enabled ? "active" : "paused";
			}
		};
		return [...visible].sort((a, b) => {
			const cmp = sortValue(a).localeCompare(sortValue(b));
			return sortDirection === "asc" ? cmp : -cmp;
		});
	}, [
		visible,
		sortField,
		sortDirection,
		usersById,
		lastRunById,
		lastRunSortMode,
	]);

	const groups = useMemo(
		() => listAutomationGroups(automations),
		[automations],
	);
	// Flat until some automation in this tab has a group.
	const sections = useMemo(
		() =>
			tabVisible.some((a) => a.group) ? groupAutomations(sortedVisible) : null,
		[tabVisible, sortedVisible],
	);

	// Only your own automations take actions, so Mine selects. Archived rows
	// you may restore or delete (yours, or any as an organization owner) select too.
	const archivedTab = scope === "archived";
	const selectable = scope === "mine" || archivedTab;
	const canSelect = useCallback(
		(automation: AutomationListItem) =>
			!archivedTab || automation.ownerUserId === currentUserId || isOrgOwner,
		[archivedTab, currentUserId, isOrgOwner],
	);
	const shownOrder = useMemo(() => {
		if (!selectable) return [];
		const rows = sections
			? sections.flatMap(({ group, items }) =>
					collapsedGroups.has(group ?? UNGROUPED_KEY) ? [] : items,
				)
			: sortedVisible;
		return rows.filter(canSelect).map((row) => row.id);
	}, [selectable, sections, sortedVisible, collapsedGroups, canSelect]);
	const {
		selected,
		toggle: toggleSelected,
		setMany: setSelectedMany,
		clear: clearSelection,
	} = useRowSelection(shownOrder);
	const selectedRows = useMemo(
		() => tabVisible.filter((a) => selected.has(a.id)),
		[tabVisible, selected],
	);
	const selectionActive = selected.size > 0;
	// Rows sit under a group header, or make room for checkboxes.
	const indentRows = sections !== null || selectionActive;

	// Dragging rows between sections changes their group, as in Linear.
	const canDrag = scope === "mine" && sections !== null;
	const sensors = useSensors(
		useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
	);
	const [dragIds, setDragIds] = useState<string[] | null>(null);
	const [overGroupKey, setOverGroupKey] = useState<string | null>(null);
	const draggedRows = useMemo(
		() => (dragIds ? automations.filter((a) => dragIds.includes(a.id)) : []),
		[automations, dragIds],
	);
	const groupKeyOf = (group: string | null) => group ?? UNGROUPED_KEY;
	// A section lights up only when dropping there would move something.
	const dropActiveFor = (group: string | null) =>
		dragIds !== null &&
		overGroupKey === groupKeyOf(group) &&
		draggedRows.some((a) => a.group !== group);

	const endDrag = () => {
		setDragIds(null);
		setOverGroupKey(null);
	};
	const handleDragStart = ({ active }: DragStartEvent) => {
		const id = String(active.id);
		setDragIds(
			selected.has(id)
				? shownOrder.filter((rowId) => selected.has(rowId))
				: [id],
		);
	};
	const handleDragOver = ({ over }: DragOverEvent) => {
		const group = over?.data.current?.group as string | null | undefined;
		setOverGroupKey(group === undefined ? null : groupKeyOf(group));
	};
	const handleDragEnd = ({ over }: DragEndEvent) => {
		// The drop's mouseup would otherwise also click the row under it.
		const swallowClick = (event: MouseEvent) => {
			event.stopPropagation();
			event.preventDefault();
		};
		window.addEventListener("click", swallowClick, {
			capture: true,
			once: true,
		});
		setTimeout(
			() => window.removeEventListener("click", swallowClick, true),
			0,
		);

		const target = over?.data.current?.group as string | null | undefined;
		const moving = draggedRows.filter((a) => a.group !== target);
		endDrag();
		if (target === undefined || moving.length === 0) return;
		const [only] = moving;
		setGroup({
			ids: moving.map((a) => a.id),
			name: moving.length === 1 ? only?.name : undefined,
			group: target,
		});
	};
	const allShownSelected =
		shownOrder.length > 0 && selected.size === shownOrder.length;

	useEffect(() => {
		if (!selectable) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.defaultPrevented) return;
			if (
				document.querySelector("[role=menu],[role=dialog],[role=alertdialog]")
			) {
				return;
			}
			const target = event.target as HTMLElement | null;
			const typing =
				target?.closest("input, textarea, [contenteditable=true]") != null;
			if (event.key === "Escape" && selected.size > 0) {
				clearSelection();
			} else if (
				!typing &&
				event.key === "a" &&
				(event.metaKey || event.ctrlKey)
			) {
				event.preventDefault();
				setSelectedMany(shownOrder, true);
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [selectable, selected, shownOrder, clearSelection, setSelectedMany]);

	const navigate = useNavigate();
	const { createSession, isPending: creatingWithAgent } =
		useCreateAgentSession();
	// Automations are Pro. Creating, running, and resuming go through the
	// paywall; the server refuses the same three, so this is the friendly
	// front of one gate. Pausing, editing, and deleting stay open so a
	// downgraded org keeps control of what it has.
	const { gateFeature, hasAccess, isReady: planReady } = usePaywall();
	const showProBadge = planReady && !hasAccess(GATED_FEATURES.AUTOMATIONS);

	const { create: createAutomation, isPending: creatingAutomation } =
		useCreateAutomation();
	const recentProjectId = recentProjects.find((p) => p != null)?.id ?? null;

	const handleSelectTemplate = (template: AutomationTemplate) =>
		createAutomation({
			name: i18n._(template.name),
			prompt: template.prompt,
			agent: template.agentType,
			projectId: recentProjectId,
			rrule: template.rrule,
		});

	const handleCreateManually = () =>
		createAutomation({ prompt: "", projectId: recentProjectId });

	const handleCreateWithAgent = () => {
		if (creatingWithAgent) return;
		gateFeature(
			GATED_FEATURES.AUTOMATIONS,
			() => void createSession(AUTOMATION_AGENT_PROMPT),
		);
	};

	const showOwnerColumn = scope !== "mine";
	const scheduleWidth = showOwnerColumn ? "w-[16%]" : "w-[18%]";
	const lastRunWidth = "w-[14%]";
	const statusWidth = showOwnerColumn ? "w-[12%]" : "w-[13%]";
	const columnCount = showOwnerColumn ? 6 : 5;
	const showAutomationLoading = archivedTab
		? archivedQuery.isPending
		: automationsPending;
	// A failed read has no rows either, but it is not an empty org — it must not
	// strip the page chrome or claim the org has no automations.
	const showAutomationError = archivedTab
		? archivedQuery.isError && archivedAutomations.length === 0
		: automationsFailed && automations.length === 0;
	const listError = archivedTab ? archivedQuery.error : automationsError;
	// True first run: nothing in the org — stats/tabs/search are noise.
	const orgEmpty =
		!automationsPending &&
		!automationsFailed &&
		archivedQuery.isSuccess &&
		automations.length === 0 &&
		archivedAutomations.length === 0;
	const tabEmpty =
		!showAutomationLoading && !showAutomationError && tabVisible.length === 0;
	const showMineEmptyState = orgEmpty || (tabEmpty && scope === "mine");
	const showTeamEmptyState = tabEmpty && scope === "team";
	const showArchivedEmptyState = tabEmpty && scope === "archived";

	const renderAutomationRow = (automation: AutomationListItem) => (
		<AutomationRow
			key={automation.id}
			automation={automation}
			owner={usersById.get(automation.ownerUserId)}
			showOwner={showOwnerColumn}
			project={
				automation.v2ProjectId === null
					? undefined
					: projectsById.get(automation.v2ProjectId)
			}
			isSession={automation.v2ProjectId === null}
			lastRun={lastRunById.get(automation.id) ?? null}
			now={now}
			isOwner={automation.ownerUserId === currentUserId}
			canArchive={automation.ownerUserId === currentUserId || isOrgOwner}
			isRetrying={retryingIds.has(automation.id)}
			groups={groups}
			indented={indentRows}
			drag={
				canDrag
					? {
							enabled: true,
							dimmed: dragIds?.includes(automation.id) ?? false,
							dropActive: dropActiveFor(automation.group),
						}
					: undefined
			}
			selection={
				selectable && canSelect(automation)
					? {
							selected: selected.has(automation.id),
							active: selectionActive,
							onSelect: (event) => toggleSelected(automation.id, event),
						}
					: undefined
			}
			onMoveToGroup={(a, group) =>
				setGroup({ ids: [a.id], name: a.name, group })
			}
			onRunNow={(a) =>
				gateFeature(GATED_FEATURES.AUTOMATIONS, () =>
					runNowMutation.mutate({
						id: a.id,
						name: a.name,
						targetHostId: a.targetHostId,
					}),
				)
			}
			onToggleEnabled={(a) => {
				const toggle = () =>
					setEnabledMutation.mutate({
						id: a.id,
						enabled: !a.enabled,
						name: a.name,
					});
				if (a.enabled) toggle();
				else gateFeature(GATED_FEATURES.AUTOMATIONS, toggle);
			}}
			onArchive={(a) => archiveAutomations([a])}
			onRestore={(a) => restoreAutomations([a])}
			onDelete={(a) => confirmDeleteAutomations([a])}
		/>
	);

	return (
		<div className="relative flex h-full w-full flex-1 flex-col overflow-hidden">
			<PageHeader />

			<div className="min-h-0 flex-1 overflow-y-auto">
				<div className="mx-auto flex min-h-full w-full max-w-5xl flex-col px-8 pt-4 pb-12">
					<FeatureHeader
						title={<Trans>Automations</Trans>}
						docsUrl={`${COMPANY.DOCS_URL}/automations`}
						onCreate={handleCreateWithAgent}
						isCreating={creatingWithAgent}
						showCreate={!orgEmpty}
						createDescription={<Trans>Describe the work to your agent</Trans>}
						primaryAction={{
							label: <Trans>New automation</Trans>,
							onSelect: handleCreateManually,
							disabled: creatingAutomation,
						}}
					/>

					{/* Stats are org-wide, so they stay put while the tabs swap;
					    only a truly empty org drops them. */}
					{!orgEmpty && (
						<div className="mt-5">
							{automationsPending || statsPending ? (
								<div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
									{["a", "b", "c", "d", "e"].map((key) => (
										<Skeleton key={key} className="h-[70px] w-full" />
									))}
								</div>
							) : !countsReady ? null : !orgRunStats ? (
								<div className="flex h-[70px] items-center justify-center gap-2 rounded-lg border text-sm text-muted-foreground">
									<Trans>Couldn't load runs</Trans>
									<Button
										variant="outline"
										size="sm"
										onClick={() => void retryStats()}
									>
										<Trans>Try again</Trans>
									</Button>
								</div>
							) : (
								<AutomationStatCards
									totalAutomations={automations.length}
									succeeded7d={orgRunStats.succeeded}
									failed7d={orgRunStats.failed}
									missed7d={orgRunStats.missed}
									buckets={orgRunStats.buckets}
									onShowFailed={() =>
										navigate({
											to: "/automations/runs",
											search: { status: "failed", scope: "all" },
										})
									}
									onShowMissed={() =>
										navigate({
											to: "/automations/runs",
											search: { status: "missed", scope: "all" },
										})
									}
									onShowHistory={() =>
										navigate({
											to: "/automations/runs",
											search: { scope: "all" },
										})
									}
								/>
							)}
						</div>
					)}

					{!orgEmpty && (
						<div className="mt-6 flex items-center justify-between gap-2">
							<Tabs value={scope} onValueChange={handleScopeChange}>
								<TabsList className="h-8 bg-transparent p-0 gap-1">
									<TabsTrigger
										value="mine"
										className="h-8 rounded-md px-3 data-[state=active]:bg-accent data-[state=active]:text-foreground data-[state=inactive]:text-muted-foreground"
									>
										<span className="text-sm">
											<Trans>Mine</Trans>
										</span>
										<span className="ml-1 tabular-nums text-xs text-muted-foreground">
											{countsReady && currentUserId ? mineCount : "—"}
										</span>
									</TabsTrigger>
									<TabsTrigger
										value="team"
										className="h-8 rounded-md px-3 data-[state=active]:bg-accent data-[state=active]:text-foreground data-[state=inactive]:text-muted-foreground"
									>
										<span className="text-sm">
											<Trans>Team</Trans>
										</span>
										<span className="ml-1 tabular-nums text-xs text-muted-foreground">
											{countsReady && currentUserId ? teamCount : "—"}
										</span>
									</TabsTrigger>
									{(archivedAutomations.length > 0 ||
										archivedQuery.isError ||
										archivedTab) && (
										<>
											<div className="mx-1 h-4 w-px bg-border" />
											<TabsTrigger
												value="archived"
												className="h-8 rounded-md px-3 data-[state=active]:bg-accent data-[state=active]:text-foreground data-[state=inactive]:text-muted-foreground/60 data-[state=inactive]:hover:text-muted-foreground"
											>
												<span className="text-sm">
													<Trans>Archived</Trans>
												</span>
											</TabsTrigger>
										</>
									)}
								</TabsList>
							</Tabs>
							<div className="flex items-center gap-2">
								<Button
									type="button"
									variant="ghost"
									size="sm"
									className="h-8 gap-1.5 px-3 text-muted-foreground hover:text-foreground"
									onClick={() =>
										navigate({
											to: "/automations/runs",
											search: { scope: scope === "mine" ? "mine" : "all" },
										})
									}
								>
									<span>
										<Trans>All runs</Trans>
									</span>
									<LuArrowUpRight className="size-3.5" />
								</Button>
								<div className="relative">
									<LuSearch className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
									<Input
										value={search}
										onChange={(e) => setSearch(e.target.value)}
										placeholder={t({
											message: "Search",
										})}
										aria-label={t({
											message: "Search automations",
										})}
										className="h-8 w-44 pl-8"
									/>
								</div>
							</div>
						</div>
					)}

					<div className={cn("mt-3", tabEmpty && "flex flex-1 flex-col")}>
						{showAutomationLoading ? (
							<div className="space-y-2">
								{["a", "b", "c", "d", "e", "f"].map((key) => (
									<Skeleton key={key} className="h-10 w-full" />
								))}
							</div>
						) : showAutomationError ? (
							<Empty className="rounded-xl border border-border py-16">
								<EmptyHeader>
									<EmptyMedia
										variant="icon"
										className="size-14 [&_svg:not([class*='size-'])]:size-7"
									>
										<LuTriangleAlert />
									</EmptyMedia>
									<EmptyTitle>
										<Trans>Couldn't load automations</Trans>
									</EmptyTitle>
									<EmptyDescription className="select-text cursor-text">
										{listError instanceof Error ? (
											listError.message
										) : (
											<Trans>The request failed.</Trans>
										)}
									</EmptyDescription>
								</EmptyHeader>
								<Button
									variant="outline"
									size="sm"
									onClick={() => {
										void (archivedTab
											? archivedQuery.refetch()
											: refetchAutomations());
									}}
								>
									<LuRotateCw className="size-4" />
									<span>
										<Trans>Try again</Trans>
									</span>
								</Button>
							</Empty>
						) : showMineEmptyState ? (
							<div className="flex flex-1 flex-col py-6">
								<AutomationsEmptyState
									onSelectTemplate={handleSelectTemplate}
									onCreateWithAgent={handleCreateWithAgent}
									isCreating={creatingWithAgent}
									onCreateManually={handleCreateManually}
									isCreatingManually={creatingAutomation}
									showProBadge={showProBadge}
								/>
							</div>
						) : showTeamEmptyState ? (
							<Empty className="rounded-xl border border-border py-16">
								<EmptyHeader>
									<EmptyMedia
										variant="icon"
										className="size-14 [&_svg:not([class*='size-'])]:size-7"
									>
										<LuSearchX />
									</EmptyMedia>
									<EmptyTitle>
										<Trans>No team automations</Trans>
									</EmptyTitle>
									<EmptyDescription>
										<Trans>
											Nobody on your team has shared automations yet.
										</Trans>
									</EmptyDescription>
								</EmptyHeader>
							</Empty>
						) : showArchivedEmptyState ? (
							<Empty className="rounded-xl border border-border py-16">
								<EmptyHeader>
									<EmptyMedia
										variant="icon"
										className="size-14 [&_svg:not([class*='size-'])]:size-7"
									>
										<LuArchive />
									</EmptyMedia>
									<EmptyTitle>
										<Trans>No archived automations</Trans>
									</EmptyTitle>
								</EmptyHeader>
							</Empty>
						) : (
							// No overflow-hidden: it would break the sticky header, which
							// sticks relative to the page scroll container.
							<div className="rounded-xl border border-border">
								<DndContext
									sensors={sensors}
									collisionDetection={pointerWithin}
									autoScroll={{ threshold: { x: 0, y: 0.1 } }}
									onDragStart={handleDragStart}
									onDragOver={handleDragOver}
									onDragEnd={handleDragEnd}
									onDragCancel={endDrag}
								>
									<Table className="table-fixed">
										{/* Radius + bg live on the corner cells: Chromium ignores
									    border-radius on table-header-groups, so a thead bg pokes
									    square past the container's rounded corners. */}
										<TableHeader className="sticky top-0 z-10 shadow-[inset_0_-1px_0_0_var(--color-border)] [&_th]:bg-background [&_tr>th:first-child]:rounded-tl-xl [&_tr>th:last-child]:rounded-tr-xl [&_tr]:border-b-0">
											<TableRow className="hover:bg-transparent">
												<TableHead
													className={cn(
														DATA_TABLE_HEAD_CELL,
														"relative transition-[padding] duration-150",
														indentRows ? "pl-11" : "pl-4",
													)}
												>
													{selectable && selectionActive && (
														<Checkbox
															checked={allShownSelected}
															data-partial={
																(selectionActive && !allShownSelected) ||
																undefined
															}
															onClick={(event) => {
																event.preventDefault();
																if (allShownSelected) clearSelection();
																else setSelectedMany(shownOrder, true);
															}}
															aria-label={t({ message: "Select all" })}
															className="absolute inset-y-0 left-3.5 my-auto !translate-y-0 data-[partial]:border-primary animate-in fade-in duration-150"
														/>
													)}
													<SortableHeader
														field="name"
														label={t({
															message: "Name",
														})}
														sortField={sortField}
														sortDirection={sortDirection}
														onSort={handleSort}
													/>
												</TableHead>
												{showOwnerColumn && (
													<TableHead
														className={cn(DATA_TABLE_HEAD_CELL, "w-[14%]")}
													>
														<SortableHeader
															field="owner"
															label={t({
																message: "Owner",
															})}
															sortField={sortField}
															sortDirection={sortDirection}
															onSort={handleSort}
														/>
													</TableHead>
												)}
												<TableHead
													className={cn(DATA_TABLE_HEAD_CELL, scheduleWidth)}
												>
													<SortableHeader
														field="schedule"
														label={t({
															message: "Schedule",
														})}
														sortField={sortField}
														sortDirection={sortDirection}
														onSort={handleSort}
													/>
												</TableHead>
												<TableHead
													className={cn(DATA_TABLE_HEAD_CELL, statusWidth)}
												>
													<SortableHeader
														field="status"
														label={t({
															message: "Status",
														})}
														sortField={sortField}
														sortDirection={sortDirection}
														onSort={handleSort}
													/>
												</TableHead>
												<TableHead
													className={cn(DATA_TABLE_HEAD_CELL, lastRunWidth)}
												>
													<SortableHeader
														field="lastRun"
														label={
															sortField !== "lastRun"
																? t({ message: "Last run" })
																: lastRunSortMode === "time"
																	? t({ message: "Last run (time)" })
																	: t({ message: "Last run (result)" })
														}
														sortField={sortField}
														sortDirection={sortDirection}
														onSort={handleSort}
													/>
												</TableHead>
												<TableHead
													className={cn(DATA_TABLE_HEAD_CELL, "w-20 pr-4")}
												/>
											</TableRow>
										</TableHeader>
										<TableBody>
											{visible.length === 0 ? (
												<TableRow className="hover:bg-transparent">
													<TableCell
														colSpan={columnCount}
														className="h-24 text-center text-sm text-muted-foreground"
													>
														<Trans>No automations match</Trans>
													</TableCell>
												</TableRow>
											) : sections ? (
												sections.map(({ group, items }) => {
													const key = group ?? UNGROUPED_KEY;
													const collapsed = collapsedGroups.has(key);
													return (
														<Fragment key={key}>
															<AutomationGroupHeaderRow
																group={group}
																count={items.length}
																collapsed={collapsed}
																columnCount={columnCount}
																onToggle={() => toggleGroupCollapsed(key)}
																onCreate={() =>
																	createAutomation({
																		prompt: "",
																		projectId: recentProjectId,
																		group,
																	})
																}
																isCreating={creatingAutomation}
																onSelectAll={
																	selectable && !collapsed
																		? () => {
																				const ids = items
																					.filter(canSelect)
																					.map((a) => a.id);
																				setSelectedMany(
																					ids,
																					!ids.every((id) => selected.has(id)),
																				);
																			}
																		: undefined
																}
																onDeleteGroup={
																	scope === "mine" && group !== null
																		? () =>
																				setPendingGroupDelete({
																					group,
																					ids: items.map((a) => a.id),
																				})
																		: undefined
																}
																drop={
																	canDrag
																		? { active: dropActiveFor(group) }
																		: undefined
																}
															/>
															{!collapsed && items.map(renderAutomationRow)}
														</Fragment>
													);
												})
											) : (
												sortedVisible.map(renderAutomationRow)
											)}
										</TableBody>
									</Table>
									<DragOverlay dropAnimation={null} modifiers={[snapToCursor]}>
										{dragIds && (
											<AutomationDragPreview
												name={draggedRows[0]?.name}
												count={dragIds.length}
											/>
										)}
									</DragOverlay>
								</DndContext>
							</div>
						)}
					</div>

					{!cliHintDismissed && !showAutomationLoading && !tabEmpty && (
						<div className="relative mt-4 flex items-center gap-2.5 rounded-lg border border-border/60 px-3 py-2 pr-9">
							<LuTerminal className="size-3.5 shrink-0 text-muted-foreground" />
							<p className="min-w-0 truncate text-xs text-muted-foreground">
								<Trans>
									Tell any agent to use the{" "}
									<code className="select-text cursor-text rounded bg-accent/60 px-1 py-0.5 font-mono text-[11px] text-foreground">
										superset
									</code>{" "}
									CLI to spin up workspaces, run tasks, or manage automations.
								</Trans>{" "}
								<a
									href={`${COMPANY.DOCS_URL}/cli/getting-started`}
									target="_blank"
									rel="noreferrer"
									className="font-medium text-foreground underline underline-offset-2 hover:text-foreground/80"
								>
									<Trans>CLI docs</Trans>
								</a>
							</p>
							<Button
								type="button"
								variant="ghost"
								size="icon-sm"
								onClick={() => setCliHintDismissed(true)}
								aria-label={t({
									message: "Dismiss",
								})}
								className="absolute right-1.5 top-1/2 size-6 -translate-y-1/2 text-muted-foreground hover:text-foreground"
							>
								<LuX className="size-3.5" />
							</Button>
						</div>
					)}
				</div>
			</div>

			{selectable && selectionActive && (
				<div className="pointer-events-none absolute inset-x-0 bottom-6 z-20 flex justify-center px-4 animate-in fade-in slide-in-from-bottom-2 duration-150">
					<AutomationBulkBar
						count={selected.size}
						groups={groups}
						currentGroup={
							selectedRows.every((a) => a.group === selectedRows[0]?.group)
								? (selectedRows[0]?.group ?? null)
								: undefined
						}
						canPause={selectedRows.some((a) => a.enabled)}
						canResume={selectedRows.some((a) => !a.enabled)}
						busy={bulkEnabledMutation.isPending || archivePending}
						onMove={(group) => setGroup({ ids: [...selected], group })}
						onPause={() =>
							bulkEnabledMutation.mutate({
								ids: selectedRows.filter((a) => a.enabled).map((a) => a.id),
								enabled: false,
							})
						}
						onResume={() =>
							gateFeature(GATED_FEATURES.AUTOMATIONS, () =>
								bulkEnabledMutation.mutate({
									ids: selectedRows.filter((a) => !a.enabled).map((a) => a.id),
									enabled: true,
								}),
							)
						}
						onArchive={() => {
							archiveAutomations(selectedRows);
							clearSelection();
						}}
						archived={archivedTab}
						onRestore={() => {
							restoreAutomations(selectedRows);
							clearSelection();
						}}
						onDelete={() =>
							confirmDeleteAutomations(selectedRows, {
								onDeleted: clearSelection,
							})
						}
						onClear={clearSelection}
					/>
				</div>
			)}

			<HostOfflineRunDialog
				hostId={hostOfflineRun?.hostId ?? null}
				open={!!hostOfflineRun}
				onOpenChange={(next) => {
					if (!next) setHostOfflineRun(null);
				}}
			/>

			<AlertDialog
				open={!!pendingGroupDelete}
				onOpenChange={(next) => {
					if (!next) setPendingGroupDelete(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							<Trans>Delete group "{pendingGroupDelete?.group}"?</Trans>
						</AlertDialogTitle>
						<AlertDialogDescription>
							<Plural
								value={pendingGroupDelete?.ids.length ?? 0}
								one="Its # automation moves to No group. The automation itself is kept."
								other="Its # automations move to No group. The automations themselves are kept."
							/>
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>
							<Trans>Cancel</Trans>
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={() => {
								if (!pendingGroupDelete) return;
								const { group, ids } = pendingGroupDelete;
								setGroup({
									ids,
									group: null,
									successMessage: t({ message: `Deleted group "${group}"` }),
								});
								setPendingGroupDelete(null);
							}}
						>
							<Trans>Delete group</Trans>
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
