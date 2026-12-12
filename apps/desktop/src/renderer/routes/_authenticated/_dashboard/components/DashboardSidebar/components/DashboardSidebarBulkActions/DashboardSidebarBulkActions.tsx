import { plural } from "@lingui/core/macro";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { useEffect, useMemo } from "react";
import {
	LuArchive,
	LuFolderInput,
	LuFolderPlus,
	LuPin,
	LuTrash2,
	LuUngroup,
	LuX,
} from "react-icons/lu";
import { useBulkWorkspaceMoveActions } from "../../hooks/useBulkWorkspaceMoveActions";
import { useBulkWorkspaceRemoveActions } from "../../hooks/useBulkWorkspaceRemoveActions";
import { SESSIONS_CONTAINER } from "../../hooks/useSidebarDnd";
import {
	shouldSelectAllWorkspaces,
	useDashboardSidebarSelection,
} from "../../providers/DashboardSidebarSelectionProvider";
import type {
	DashboardSidebarProject,
	DashboardSidebarProjectChild,
	DashboardSidebarWorkspace,
} from "../../types";

interface DashboardSidebarBulkActionsProps {
	projects: DashboardSidebarProject[];
	sessionChildren: DashboardSidebarProjectChild[];
}

/**
 * The toolbar of a multi-row selection. It lies over the top of the sidebar
 * scroller and takes no height, so the rows under the pointer hold still
 * when a selection starts in any lane.
 */

export function DashboardSidebarBulkActions({
	projects,
	sessionChildren,
}: DashboardSidebarBulkActionsProps) {
	const { t } = useLingui();
	const { clearSelection, selectedProjectId, selectWorkspaces } =
		useDashboardSidebarSelection();
	const isSessionsLane = selectedProjectId === SESSIONS_CONTAINER;
	const selectedLaneChildren = useMemo(
		() =>
			isSessionsLane
				? sessionChildren
				: (projects.find((project) => project.id === selectedProjectId)
						?.children ?? []),
		[projects, sessionChildren, selectedProjectId, isSessionsLane],
	);
	const { workspacesById, sectionIdByWorkspaceId } = useMemo(() => {
		const workspaceById = new Map<string, DashboardSidebarWorkspace>();
		const sectionByWorkspaceId = new Map<string, string>();

		for (const child of selectedLaneChildren) {
			if (child.type === "workspace") {
				workspaceById.set(child.workspace.id, child.workspace);
				continue;
			}

			for (const workspace of child.section.workspaces) {
				workspaceById.set(workspace.id, workspace);
				sectionByWorkspaceId.set(workspace.id, child.section.id);
			}
		}

		return {
			workspacesById: workspaceById,
			sectionIdByWorkspaceId: sectionByWorkspaceId,
		};
	}, [selectedLaneChildren]);
	const {
		createGroupFromSelection,
		groupedWorkspaceIds,
		moveSelectionToSection,
		pinSelection,
		sectionMenuState,
		sections,
		selectedWorkspaces,
		ungroupSelection,
	} = useBulkWorkspaceMoveActions({
		projectId: isSessionsLane ? null : selectedProjectId,
		workspacesById,
		sectionIdByWorkspaceId,
	});

	const { archivableCount, archiveSelection, deletableCount, requestDelete } =
		useBulkWorkspaceRemoveActions(selectedWorkspaces);

	const hasSelection = selectedWorkspaces.length > 0;
	useEffect(() => {
		if (!hasSelection || selectedProjectId === null) return;
		const handleKeyDown = (event: KeyboardEvent) => {
			const hasOpenOverlay =
				document.querySelector(
					'[role="dialog"], [role="alertdialog"], [role="menu"]',
				) !== null;
			if (
				!shouldSelectAllWorkspaces({
					key: event.key,
					ctrlKey: event.ctrlKey,
					metaKey: event.metaKey,
					shiftKey: event.shiftKey,
					altKey: event.altKey,
					target: event.target,
					hasOpenOverlay,
				})
			) {
				return;
			}
			event.preventDefault();
			selectWorkspaces(selectedProjectId, [...workspacesById.keys()]);
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [hasSelection, selectedProjectId, selectWorkspaces, workspacesById]);

	if (!hasSelection) return null;

	return (
		// -mb-3 cancels the `mt-3 first:mt-0` the first lane gains once it is
		// no longer the scroller's first child.
		<div className="-mb-3 sticky top-0 z-10 h-0 w-full">
			<div
				role="toolbar"
				aria-label={t({
					message: "Selected workspace actions",
				})}
				className="absolute inset-x-0 top-0 flex h-7 items-center gap-0.5 bg-background/85 pl-2 pr-2 backdrop-blur-sm"
			>
				<Tooltip delayDuration={300}>
					<TooltipTrigger asChild>
						<button
							type="button"
							onClick={clearSelection}
							className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground"
							aria-label={t({
								message: "Clear workspace selection",
							})}
						>
							<LuX className="size-3.5" />
						</button>
					</TooltipTrigger>
					<TooltipContent side="bottom">
						<Trans>Clear selection (Esc)</Trans>
					</TooltipContent>
				</Tooltip>

				<span className="min-w-0 flex-1 truncate pl-1 text-xs font-medium text-foreground">
					<Plural
						value={selectedWorkspaces.length}
						one="# workspace"
						other="# workspaces"
					/>
				</span>

				<div className="mx-1 h-4 w-px bg-border" />
				<Tooltip delayDuration={300}>
					<TooltipTrigger asChild>
						<button
							type="button"
							onClick={pinSelection}
							className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground"
							aria-label={t({
								message: "Pin selected workspaces",
							})}
						>
							<LuPin className="size-3.5" />
						</button>
					</TooltipTrigger>
					<TooltipContent side="bottom">
						<Trans>Pin</Trans>
					</TooltipContent>
				</Tooltip>

				<DropdownMenu>
					<Tooltip delayDuration={300}>
						<TooltipTrigger asChild>
							<DropdownMenuTrigger asChild>
								<button
									type="button"
									className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground"
									aria-label={t({
										message: plural(selectedWorkspaces.length, {
											one: "Move # selected workspace to a group",
											other: "Move # selected workspaces to a group",
										}),
									})}
								>
									<LuFolderInput className="size-3.5" />
								</button>
							</DropdownMenuTrigger>
						</TooltipTrigger>
						<TooltipContent side="bottom">
							<Trans>Move to group</Trans>
						</TooltipContent>
					</Tooltip>
					<DropdownMenuContent align="end" side="bottom" className="w-48">
						{sections?.map((section) => (
							<DropdownMenuItem
								key={section.id}
								onSelect={() => moveSelectionToSection(section.id)}
							>
								<span
									className="size-2 shrink-0 rounded-full bg-muted-foreground/40"
									style={
										section.color
											? { backgroundColor: section.color }
											: undefined
									}
								/>
								<span className="truncate">{section.name}</span>
							</DropdownMenuItem>
						))}
						{sectionMenuState !== "populated" && (
							<DropdownMenuItem disabled>
								{sectionMenuState === "empty" ? (
									<Trans>No groups yet</Trans>
								) : (
									<Trans>Loading groups…</Trans>
								)}
							</DropdownMenuItem>
						)}
						<DropdownMenuSeparator />
						<DropdownMenuItem onSelect={createGroupFromSelection}>
							<LuFolderPlus className="size-4" />
							<Trans>Create new group</Trans>
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>

				<Tooltip delayDuration={300}>
					<TooltipTrigger asChild>
						<button
							type="button"
							disabled={groupedWorkspaceIds.length === 0}
							onClick={ungroupSelection}
							className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
							aria-label={t({
								message: "Ungroup selected workspaces",
							})}
						>
							<LuUngroup className="size-3.5" />
						</button>
					</TooltipTrigger>
					<TooltipContent side="bottom">
						<Trans>Ungroup</Trans>
					</TooltipContent>
				</Tooltip>

				{deletableCount > 0 && (
					<Tooltip delayDuration={300}>
						<TooltipTrigger asChild>
							<button
								type="button"
								onClick={requestDelete}
								className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
								aria-label={t({
									message: "Delete selected workspaces",
								})}
							>
								<LuTrash2 className="size-3.5" />
							</button>
						</TooltipTrigger>
						<TooltipContent side="bottom">
							<Trans>Delete</Trans>
						</TooltipContent>
					</Tooltip>
				)}

				{archivableCount > 0 && (
					<Tooltip delayDuration={300}>
						<TooltipTrigger asChild>
							<button
								type="button"
								onClick={archiveSelection}
								className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground"
								aria-label={t({
									message: "Archive selected cloud workspaces",
								})}
							>
								<LuArchive className="size-3.5" />
							</button>
						</TooltipTrigger>
						<TooltipContent side="bottom">
							<Trans>Archive</Trans>
						</TooltipContent>
					</Tooltip>
				)}
			</div>
		</div>
	);
}
