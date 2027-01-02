import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useLingui } from "@lingui/react/macro";
import { SESSIONS_TAG_SCOPE } from "@superset/shared/workspace-tags";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { useCallback, useEffect, useState } from "react";
import { HiMiniPlus } from "react-icons/hi2";
import { useUserPreferences } from "renderer/hooks/useUserPreferences";
import { useDashboardSidebarSectionRename } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/components/DashboardSidebarSectionRenameContext";
import { parseSidebarFolderKey } from "renderer/routes/_authenticated/utils/workspaceTagFolders";
import { RenameInput } from "renderer/screens/main/components/WorkspaceSidebar/RenameInput";
import { PROJECT_COLOR_DEFAULT } from "shared/constants/project-colors";
import { getBlockedDragProps } from "../../hooks/useBlockedDragNotice";
import { useHidesActiveWorkspace } from "../../hooks/useHidesActiveWorkspace";
import { useDashboardSidebarDnd } from "../../hooks/useSidebarDnd";
import { useDashboardSidebarActions } from "../../providers/DashboardSidebarActionsProvider";
import type {
	DashboardSidebarSection,
	DashboardSidebarWorkspaceIndentation,
} from "../../types";
import { DashboardSidebarGroupHeader } from "../DashboardSidebarGroupHeader";
import {
	DashboardSidebarSectionActionsDropdown,
	DashboardSidebarSectionContextMenu,
} from "../DashboardSidebarSection/components/DashboardSidebarSectionContextMenu";

interface SortableSectionHeaderProps {
	sortableId: string;
	section: DashboardSidebarSection;
	/** Column of the lane's ungrouped rows; the header lines up with them. */
	indentation?: Exclude<DashboardSidebarWorkspaceIndentation, "grouped">;
	onDelete: (sectionId: string) => void;
	onRename: (sectionId: string, name: string) => void;
	onToggleCollapse: (sectionId: string) => void;
	onNewWorkspace: (sectionId: string) => void;
}

export function SortableSectionHeader({
	sortableId,
	section,
	indentation,
	onDelete,
	onRename,
	onToggleCollapse,
	onNewWorkspace,
}: SortableSectionHeaderProps) {
	const { t } = useLingui();
	const { isChildDragDisabled } = useDashboardSidebarDnd();
	const { setSectionColor } = useDashboardSidebarActions();
	const { clearPendingSectionRename, pendingRenameSectionId } =
		useDashboardSidebarSectionRename();
	const [isRenaming, setIsRenaming] = useState(false);
	const [renameValue, setRenameValue] = useState(section.name);

	const { setTagFolderHidden } = useUserPreferences();
	const folderKey = parseSidebarFolderKey(section.id);
	const isSessionsFolder = folderKey?.projectId === SESSIONS_TAG_SCOPE;
	// Hiding is a per-project preference; the Sessions lane has no such
	// setting, so its folders offer no hide action.
	const onHide =
		folderKey && !isSessionsFolder
			? () => setTagFolderHidden(folderKey.projectId, folderKey.tag, true)
			: undefined;
	const startNewWorkspace = folderKey
		? () => onNewWorkspace(section.id)
		: undefined;
	const newWorkspaceLabel = isSessionsFolder
		? t({ message: "New session" })
		: t({ message: "New workspace" });
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({ id: sortableId, disabled: isChildDragDisabled });

	const hidesActiveWorkspace = useHidesActiveWorkspace(
		section.isCollapsed,
		section.workspaces,
	);

	const hasColor =
		section.color != null && section.color !== PROJECT_COLOR_DEFAULT;

	const handleSubmitRename = () => {
		const trimmed = renameValue.trim();
		if (trimmed) onRename(section.id, trimmed);
		setIsRenaming(false);
	};
	const startRename = useCallback(() => {
		setRenameValue(section.name);
		setIsRenaming(true);
	}, [section.name]);

	useEffect(() => {
		if (pendingRenameSectionId !== section.id) return;
		startRename();
		clearPendingSectionRename(section.id);
	}, [
		clearPendingSectionRename,
		pendingRenameSectionId,
		section.id,
		startRename,
	]);

	return (
		<div
			ref={setNodeRef}
			style={{
				transform: CSS.Translate.toString(transform),
				transition,
				opacity: isDragging ? 0.5 : undefined,
				boxShadow: hasColor
					? `inset 3px 0 ${section.color}`
					: "inset 2px 0 var(--color-border)",
			}}
			{...getBlockedDragProps(isChildDragDisabled)}
		>
			<DashboardSidebarSectionContextMenu
				color={section.color}
				onNewWorkspace={startNewWorkspace}
				createsSession={isSessionsFolder}
				onRename={startRename}
				onSetColor={(color) => setSectionColor(section.id, color)}
				onDelete={() => onDelete(section.id)}
				onHide={onHide}
			>
				<DashboardSidebarGroupHeader
					label={
						isRenaming ? (
							<RenameInput
								value={renameValue}
								onChange={setRenameValue}
								onSubmit={handleSubmitRename}
								onCancel={() => {
									setRenameValue(section.name);
									setIsRenaming(false);
								}}
								aria-label={t({ message: "Section name" })}
								className="-ml-1 h-5 w-full min-w-0 border-none bg-transparent px-1 py-0 text-[13px] font-medium text-muted-foreground outline-none"
							/>
						) : (
							<span className="truncate">{section.name}</span>
						)
					}
					isCollapsed={section.isCollapsed}
					isActive={hidesActiveWorkspace}
					isEditing={isRenaming}
					isDraggable={!isChildDragDisabled}
					indentation={indentation}
					onToggleCollapse={() => onToggleCollapse(section.id)}
					actions={
						<>
							{startNewWorkspace ? (
								<Tooltip delayDuration={500}>
									<TooltipTrigger asChild>
										<button
											type="button"
											onPointerDown={(event) => event.stopPropagation()}
											onClick={startNewWorkspace}
											onContextMenu={(event) => event.stopPropagation()}
											aria-label={newWorkspaceLabel}
											className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground/80 transition-colors hover:bg-fill-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
										>
											<HiMiniPlus className="size-4" />
										</button>
									</TooltipTrigger>
									<TooltipContent side="bottom">
										{newWorkspaceLabel}
									</TooltipContent>
								</Tooltip>
							) : null}
							<DashboardSidebarSectionActionsDropdown
								color={section.color}
								onNewWorkspace={startNewWorkspace}
								createsSession={isSessionsFolder}
								onRename={startRename}
								onSetColor={(color) => setSectionColor(section.id, color)}
								onDelete={() => onDelete(section.id)}
								onHide={onHide}
							/>
						</>
					}
					{...attributes}
					{...listeners}
				/>
			</DashboardSidebarSectionContextMenu>
		</div>
	);
}
