import {
	SortableContext,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { useMatchRoute } from "renderer/hooks/useMatchRoute";
import { useSidebarSectionsCollapseStore } from "renderer/stores/sidebar-sections-collapse";
import type { PinnedPage } from "../../hooks/usePinnedPages";
import {
	PINNED_CONTAINER,
	parseId,
	useDashboardSidebarDnd,
} from "../../hooks/useSidebarDnd";
import type { DashboardSidebarPinnedWorkspace } from "../../types";
import { DashboardSidebarCollapsible } from "../DashboardSidebarCollapsible";
import { DashboardSidebarSectionHeader } from "../DashboardSidebarSectionHeader";
import { DashboardSidebarWorkspaceItem } from "../DashboardSidebarWorkspaceItem";
import { PinDropTarget } from "../PinDropTarget";
import { SortableWorkspaceItem } from "../SortableWorkspaceItem";
import { PinnedPageRow } from "./components/PinnedPageRow";

interface DashboardSidebarPinnedSectionProps {
	pinnedWorkspaces: DashboardSidebarPinnedWorkspace[];
	pinnedPages: PinnedPage[];
	/** Expanded only: frozen for the length of a workspace drag. */
	showsPinnedPages: boolean;
	/** Expanded only: the lane has no rows and a workspace is being dragged. */
	showsDropZone: boolean;
	isCollapsed?: boolean;
	onUnpinPage: (pageId: string) => void;
	onWorkspaceHover: (workspaceId: string) => void | Promise<void>;
}

/**
 * Top-level "Pinned" lane. Rows are ordered by pin time ascending (new pins
 * append at the bottom) and are exempt from project grouping. Expanded rows
 * are sortable and the lane accepts workspaces dragged in from project lists
 * or Sessions (drop = pin). The header toggles a persisted collapse that
 * hides the rows, independent of the Projects header. The collapsed rail
 * renders no lane chrome anywhere, so collapsed mode is a plain icon stack.
 * Pinned pages follow the workspaces; they are not sortable.
 */
export function DashboardSidebarPinnedSection({
	pinnedWorkspaces,
	pinnedPages,
	showsPinnedPages,
	showsDropZone,
	isCollapsed = false,
	onUnpinPage,
	onWorkspaceHover,
}: DashboardSidebarPinnedSectionProps) {
	const { t } = useLingui();
	const {
		pinnedItems,
		workspacesById,
		projectsById,
		activeId,
		activeType,
		activeContainer,
	} = useDashboardSidebarDnd();
	const activeWorkspaceId = activeId ? parseId(activeId)?.realId : undefined;
	const isPinningOver =
		!showsDropZone &&
		activeType === "workspace" &&
		activeContainer === PINNED_CONTAINER &&
		!pinnedWorkspaces.some((workspace) => workspace.id === activeWorkspaceId);
	const isSectionCollapsed = useSidebarSectionsCollapseStore(
		(s) => s.collapsed.pinned,
	);
	const navigate = useNavigate();
	const matchRoute = useMatchRoute();
	const activePage = matchRoute({ to: "/pages/$slug", fuzzy: true });
	const activePageSlug = activePage ? activePage.slug : null;
	const renderPageRows = (collapsed: boolean) =>
		pinnedPages.map((page) => (
			<PinnedPageRow
				key={page.id}
				title={page.title}
				isActive={page.slug === activePageSlug}
				isCollapsed={collapsed}
				onClick={() =>
					void navigate({ to: "/pages/$slug", params: { slug: page.slug } })
				}
				onUnpin={() => onUnpinPage(page.id)}
			/>
		));

	if (isCollapsed) {
		return (
			<div className="flex flex-col gap-0.5">
				{pinnedWorkspaces.map((workspace) => (
					<DashboardSidebarWorkspaceItem
						key={workspace.id}
						workspace={workspace}
						isCollapsed
						onHoverCardOpen={onWorkspaceHover}
					/>
				))}
				{renderPageRows(true)}
			</div>
		);
	}

	return (
		<div
			data-pinned-lane={isPinningOver ? "over" : "idle"}
			className="relative isolate"
		>
			{isPinningOver && (
				<div className="-z-10 pointer-events-none absolute inset-x-2 inset-y-0 rounded-[10px] bg-fill-hover ring-1 ring-border ring-inset" />
			)}
			<DashboardSidebarSectionHeader
				label={t({ message: "Pinned" })}
				section="pinned"
			/>
			{/* Renders regardless of collapse so the first pin can always land. */}
			{showsDropZone && <PinDropTarget />}
			<DashboardSidebarCollapsible isCollapsed={isSectionCollapsed}>
				<SortableContext
					items={pinnedItems}
					strategy={verticalListSortingStrategy}
				>
					{pinnedItems.map((id) => {
						const parsed = parseId(id);
						if (!parsed || parsed.type !== "workspace") return null;
						const workspace = workspacesById.get(parsed.realId);
						if (!workspace) return null;
						const project = workspace.projectId
							? projectsById.get(workspace.projectId)
							: null;
						return (
							<SortableWorkspaceItem
								key={String(id)}
								sortableId={String(id)}
								workspace={workspace}
								indentation="top-level"
								pinnedContext={{
									projectName: project?.name ?? null,
									projectIconUrl: project?.iconUrl ?? null,
								}}
								onHoverCardOpen={onWorkspaceHover}
							/>
						);
					})}
				</SortableContext>
				{showsPinnedPages && (
					<div className="flex flex-col gap-px px-2">
						{renderPageRows(false)}
					</div>
				)}
			</DashboardSidebarCollapsible>
		</div>
	);
}
