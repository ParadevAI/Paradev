import { Plural, Trans } from "@lingui/react/macro";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	ContextMenuTrigger,
} from "@superset/ui/context-menu";
import { type ReactNode, useState } from "react";
import {
	LuArchive,
	LuArrowUp,
	LuEye,
	LuEyeOff,
	LuFolderPlus,
	LuFolderSymlink,
	LuPin,
	LuTrash2,
	LuX,
} from "react-icons/lu";
import { useBulkWorkspaceMoveActions } from "../../../../hooks/useBulkWorkspaceMoveActions";
import { useBulkWorkspaceRemoveActions } from "../../../../hooks/useBulkWorkspaceRemoveActions";
import { useDashboardSidebarHoverActions } from "../../../../providers/DashboardSidebarHoverProvider";
import { useDashboardSidebarSelection } from "../../../../providers/DashboardSidebarSelectionProvider";
import { useSidebarWorkspacesReadActions } from "../../../../providers/DashboardSidebarWorkspaceStatusProvider";
import { workspaceItemKey } from "../../../../utils/customLanes";
import { CustomLaneMenuSub } from "../../../CustomLaneMenuSub";
import { useWorkspaceBulkMenuScope } from "../WorkspaceBulkMenuScope";

interface DashboardSidebarWorkspaceBulkContextMenuProps {
	children: ReactNode;
}

export function DashboardSidebarWorkspaceBulkContextMenu({
	children,
}: DashboardSidebarWorkspaceBulkContextMenuProps) {
	const scope = useWorkspaceBulkMenuScope();
	const { setContextMenuOpen } = useDashboardSidebarHoverActions();
	const { clearSelection } = useDashboardSidebarSelection();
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
		projectId: scope?.projectId ?? null,
		workspacesById: scope?.workspacesById ?? new Map(),
		sectionIdByWorkspaceId: scope?.sectionIdByWorkspaceId ?? new Map(),
	});
	const { archivableCount, archiveSelection, deletableCount, requestDelete } =
		useBulkWorkspaceRemoveActions(selectedWorkspaces);

	const { hasUnread, markRead, markUnread } = useSidebarWorkspacesReadActions();
	const [isAnyUnread, setIsAnyUnread] = useState(false);

	if (!scope) return children;

	const count = selectedWorkspaces.length;
	const selectedIds = selectedWorkspaces.map((workspace) => workspace.id);

	return (
		<ContextMenu
			onOpenChange={(open) => {
				setContextMenuOpen(open);
				if (open) setIsAnyUnread(hasUnread(selectedIds));
			}}
		>
			<ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
			<ContextMenuContent onCloseAutoFocus={(event) => event.preventDefault()}>
				<ContextMenuItem onSelect={pinSelection}>
					<LuPin className="size-4 mr-2" />
					<Trans>Pin {count}</Trans>
				</ContextMenuItem>
				{isAnyUnread ? (
					<ContextMenuItem onSelect={() => markRead(selectedIds)}>
						<LuEye className="size-4 mr-2" />
						<Trans>Mark as Read</Trans>
					</ContextMenuItem>
				) : (
					<ContextMenuItem onSelect={() => markUnread(selectedIds)}>
						<LuEyeOff className="size-4 mr-2" />
						<Trans>Mark as Unread</Trans>
					</ContextMenuItem>
				)}
				<ContextMenuSub>
					<ContextMenuSubTrigger>
						<LuFolderSymlink className="size-4 mr-2" />
						<Trans>Move {count} to Group</Trans>
					</ContextMenuSubTrigger>
					<ContextMenuSubContent>
						{sections?.map((section) => (
							<ContextMenuItem
								key={section.id}
								onSelect={() => moveSelectionToSection(section.id)}
							>
								{section.color && (
									<span
										className="size-2 shrink-0 rounded-full mr-2"
										style={{ backgroundColor: section.color }}
									/>
								)}
								{section.name}
							</ContextMenuItem>
						))}
						{sectionMenuState !== "populated" && (
							<ContextMenuItem disabled>
								{sectionMenuState === "empty" ? (
									<Trans>No groups yet</Trans>
								) : (
									<Trans>Loading groups…</Trans>
								)}
							</ContextMenuItem>
						)}
						<ContextMenuSeparator />
						<ContextMenuItem onSelect={createGroupFromSelection}>
							<LuFolderPlus className="size-4 mr-2" />
							<Trans>Create new group</Trans>
						</ContextMenuItem>
					</ContextMenuSubContent>
				</ContextMenuSub>
				{groupedWorkspaceIds.length > 0 && (
					<ContextMenuItem onSelect={ungroupSelection}>
						<LuArrowUp className="size-4 mr-2" />
						<Trans>Ungroup</Trans>
					</ContextMenuItem>
				)}
				<CustomLaneMenuSub
					itemKeys={selectedWorkspaces.map((workspace) =>
						workspaceItemKey(workspace.id),
					)}
					homeLane={scope.projectId === null ? "sessions" : "workspaces"}
				/>
				<ContextMenuSeparator />
				{deletableCount > 0 && (
					<ContextMenuItem
						onSelect={requestDelete}
						className="text-destructive focus:text-destructive"
					>
						<LuTrash2 className="size-4 mr-2 text-destructive" />
						<Plural
							value={deletableCount}
							one="Delete # Workspace"
							other="Delete # Workspaces"
						/>
					</ContextMenuItem>
				)}
				{archivableCount > 0 && (
					<ContextMenuItem onSelect={archiveSelection}>
						<LuArchive className="size-4 mr-2" />
						<Plural
							value={archivableCount}
							one="Archive # Cloud Workspace"
							other="Archive # Cloud Workspaces"
						/>
					</ContextMenuItem>
				)}
				<ContextMenuSeparator />
				<ContextMenuItem onSelect={clearSelection}>
					<LuX className="size-4 mr-2" />
					<Trans>Clear Selection</Trans>
				</ContextMenuItem>
			</ContextMenuContent>
		</ContextMenu>
	);
}
