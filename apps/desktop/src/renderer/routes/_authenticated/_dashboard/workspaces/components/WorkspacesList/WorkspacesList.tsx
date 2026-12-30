import { Trans, useLingui } from "@lingui/react/macro";
import { i18n } from "@superset/i18n";
import { Avatar, AvatarFallback, AvatarImage } from "@superset/ui/avatar";
import { cn } from "@superset/ui/utils";
import { type Range, useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useMemo, useRef, useState } from "react";
import {
	LuChevronDown,
	LuChevronRight,
	LuMonitor,
	LuTerminal,
} from "react-icons/lu";
import { useMatchRoute } from "renderer/hooks/useMatchRoute";
import { BoardColumnIcon } from "renderer/routes/_authenticated/_dashboard/workspaces/components/BoardColumnIcon";
import { WorkspaceProjectIcon } from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceProjectIcon";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { BOARD_COLUMN_LABELS } from "renderer/routes/_authenticated/_dashboard/workspaces/utils/deriveBoardColumn";
import {
	GROUP_KEY_CLOUD,
	groupWorkspaces,
	type WorkspaceSection,
} from "renderer/routes/_authenticated/_dashboard/workspaces/utils/groupWorkspaces";
import {
	activeHeaderIndex,
	pinnedHeaderRange,
} from "renderer/routes/_authenticated/_dashboard/workspaces/utils/pinnedHeaderRange";
import { CloudGlyph } from "renderer/routes/_authenticated/components/CloudGlyph";
import { useProjectLocalMetaStore } from "renderer/stores/project-local-meta";
import { useWorkspacesFilterStore } from "../../stores/workspacesFilterStore";
import {
	WORKSPACE_ROW_HEIGHT,
	WORKSPACE_ROW_OVERSCAN,
} from "../WorkspaceRowLayout/constants";
import { WorkspacesEmptyState } from "../WorkspacesEmptyState";
import { WorkspaceRow } from "./components/WorkspaceRow";

interface WorkspacesListProps {
	workspaces: AccessibleV2Workspace[];
	isReady: boolean;
}

const ESTIMATED_HEADER_HEIGHT = 30;

type ListItem =
	| {
			kind: "header";
			key: string;
			section: WorkspaceSection;
			collapseKey: string;
			isCollapsed: boolean;
			containsCurrent: boolean;
	  }
	| { kind: "row"; key: string; workspace: AccessibleV2Workspace };

export function WorkspacesList({ workspaces, isReady }: WorkspacesListProps) {
	const matchRoute = useMatchRoute();
	const currentWorkspaceMatch = matchRoute({
		to: "/workspace/$workspaceId",
	});
	const currentWorkspaceId =
		currentWorkspaceMatch !== false ? currentWorkspaceMatch.workspaceId : null;

	const groupBy = useWorkspacesFilterStore((state) => state.groupBy);
	const orderBy = useWorkspacesFilterStore((state) => state.orderBy);
	// Status sections persist their collapse in the project-meta store under a
	// fixed seven-key set; project, host and creator keys have no deletion
	// path in that store, so they only collapse for the session.
	const persistedCollapsed = useProjectLocalMetaStore(
		(state) => state.projects,
	);
	const togglePersistedCollapsed = useProjectLocalMetaStore(
		(state) => state.toggleProjectCollapsed,
	);
	const [sessionCollapsed, setSessionCollapsed] = useState<ReadonlySet<string>>(
		() => new Set(),
	);
	const toggleCollapsed = useCallback(
		(collapseKey: string) => {
			if (collapseKey.startsWith("status:")) {
				togglePersistedCollapsed(collapseKey);
				return;
			}
			setSessionCollapsed((current) => {
				const next = new Set(current);
				if (next.has(collapseKey)) next.delete(collapseKey);
				else next.add(collapseKey);
				return next;
			});
		},
		[togglePersistedCollapsed],
	);

	const sections = useMemo(
		() => groupWorkspaces(workspaces, { groupBy, orderBy }),
		[workspaces, groupBy, orderBy],
	);

	// One flat header/row sequence for the virtualizer; collapsed sections
	// contribute their header only.
	const items = useMemo<ListItem[]>(() => {
		const list: ListItem[] = [];
		for (const section of sections) {
			const collapseKey = `${section.groupBy}:${section.key}`;
			const containsCurrent = section.workspaces.some(
				(workspace) => workspace.id === currentWorkspaceId,
			);
			const wantsCollapsed =
				section.groupBy === "status"
					? (persistedCollapsed[collapseKey]?.isCollapsed ?? false)
					: sessionCollapsed.has(collapseKey);
			const isCollapsed = wantsCollapsed && !containsCurrent;
			if (section.groupBy === "none") {
				for (const workspace of section.workspaces) {
					list.push({ kind: "row", key: workspace.id, workspace });
				}
				continue;
			}
			list.push({
				kind: "header",
				key: `header:${collapseKey}`,
				section,
				collapseKey,
				isCollapsed,
				containsCurrent,
			});
			if (isCollapsed) continue;
			for (const workspace of section.workspaces) {
				list.push({ kind: "row", key: workspace.id, workspace });
			}
		}
		return list;
	}, [sections, persistedCollapsed, sessionCollapsed, currentWorkspaceId]);

	const headerIndexes = useMemo(
		() =>
			items.flatMap((item, index) => (item.kind === "header" ? [index] : [])),
		[items],
	);

	const scrollRef = useRef<HTMLDivElement>(null);
	const rangeExtractor = useCallback(
		(range: Range) => pinnedHeaderRange(range, headerIndexes),
		[headerIndexes],
	);
	const virtualizer = useVirtualizer({
		count: items.length,
		getScrollElement: () => scrollRef.current,
		estimateSize: (index) =>
			items[index]?.kind === "header"
				? ESTIMATED_HEADER_HEIGHT
				: WORKSPACE_ROW_HEIGHT,
		getItemKey: (index) => items[index]?.key ?? index,
		overscan: WORKSPACE_ROW_OVERSCAN,
		rangeExtractor,
	});

	if (sections.length === 0) return isReady ? <WorkspacesEmptyState /> : null;

	return (
		// @container so rows can shed metadata as the pane narrows.
		<div ref={scrollRef} className="@container min-h-0 flex-1 overflow-y-auto">
			<div
				className="relative w-full"
				style={{ height: virtualizer.getTotalSize() }}
			>
				{virtualizer.getVirtualItems().map((virtualItem) => {
					const item = items[virtualItem.index];
					if (!item) return null;
					const isActiveHeader =
						item.kind === "header" &&
						virtualItem.index ===
							activeHeaderIndex(
								virtualizer.range?.startIndex ?? 0,
								headerIndexes,
							);
					return (
						<div
							key={virtualItem.key}
							data-index={virtualItem.index}
							ref={virtualizer.measureElement}
							className={cn("w-full", item.kind === "header" && "z-[5]")}
							style={
								isActiveHeader
									? { position: "sticky", top: 0 }
									: {
											position: "absolute",
											top: 0,
											left: 0,
											transform: `translateY(${virtualItem.start}px)`,
										}
							}
						>
							{item.kind === "header" ? (
								<SectionHeader
									section={item.section}
									isCollapsed={item.isCollapsed}
									containsCurrent={item.containsCurrent}
									onToggle={() => toggleCollapsed(item.collapseKey)}
								/>
							) : (
								<WorkspaceRow
									workspace={item.workspace}
									isCurrentRoute={item.workspace.id === currentWorkspaceId}
								/>
							)}
						</div>
					);
				})}
			</div>
		</div>
	);
}

interface SectionHeaderProps {
	section: WorkspaceSection;
	isCollapsed: boolean;
	containsCurrent: boolean;
	onToggle: () => void;
}

function SectionHeader({
	section,
	isCollapsed,
	containsCurrent,
	onToggle,
}: SectionHeaderProps) {
	const { t } = useLingui();
	const Chevron = isCollapsed ? LuChevronRight : LuChevronDown;

	return (
		<div className="relative flex w-full items-center border-b border-border/60 bg-muted/70 backdrop-blur">
			{/* The toggle is inert for the current workspace's section (it never
			hides), so it is disabled instead of letting clicks appear to do nothing. */}
			<button
				type="button"
				onClick={onToggle}
				disabled={containsCurrent}
				title={
					containsCurrent
						? t({ message: "Can't collapse the current workspace's section" })
						: undefined
				}
				aria-expanded={!isCollapsed}
				className="relative flex min-w-0 flex-1 items-center gap-1.5 px-6 py-1.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-inset"
			>
				<Chevron className="absolute left-1.5 size-2.5 shrink-0 text-muted-foreground/60" />
				<span aria-hidden className="flex w-3 shrink-0 items-center">
					<SectionGlyph section={section} />
				</span>
				<h3 className="min-w-0 truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
					<SectionLabel section={section} />
				</h3>
				<span className="shrink-0 text-[11px] tabular-nums text-muted-foreground/70">
					{section.workspaces.length}
				</span>
			</button>
		</div>
	);
}

function SectionLabel({ section }: { section: WorkspaceSection }) {
	const { sample } = section;
	switch (section.groupBy) {
		case "status":
			return section.column
				? i18n._(BOARD_COLUMN_LABELS[section.column])
				: null;
		case "project":
			return sample.projectName ?? <Trans>Sessions</Trans>;
		case "where":
			return section.key === GROUP_KEY_CLOUD ? (
				<Trans>Cloud</Trans>
			) : (
				sample.hostName
			);
		case "creator":
			return sample.createdByName ?? <Trans>Unknown creator</Trans>;
		default:
			return null;
	}
}

function SectionGlyph({ section }: { section: WorkspaceSection }) {
	const { sample } = section;
	switch (section.groupBy) {
		case "status":
			return section.column ? (
				<BoardColumnIcon column={section.column} className="justify-start" />
			) : null;
		case "project":
			return sample.projectId ? (
				<WorkspaceProjectIcon
					projectName={sample.projectName ?? ""}
					iconUrl={sample.projectIconUrl}
					size="sm"
					className="size-4 rounded-sm text-[9px]"
				/>
			) : (
				<LuTerminal className="size-3.5 text-muted-foreground" />
			);
		case "where":
			return section.key === GROUP_KEY_CLOUD ? (
				<CloudGlyph className="size-3.5 text-muted-foreground" />
			) : (
				<LuMonitor className="size-3.5 text-muted-foreground" />
			);
		case "creator":
			return (
				<Avatar className="size-4">
					{sample.createdByImage ? (
						<AvatarImage src={sample.createdByImage} />
					) : null}
					<AvatarFallback className="text-[8px]">
						{(sample.createdByName ?? "?").slice(0, 1).toUpperCase()}
					</AvatarFallback>
				</Avatar>
			);
		default:
			return null;
	}
}
