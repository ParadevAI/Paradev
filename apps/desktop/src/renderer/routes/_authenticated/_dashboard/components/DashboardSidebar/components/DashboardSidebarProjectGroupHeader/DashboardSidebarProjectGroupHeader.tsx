import { useDroppable } from "@dnd-kit/core";
import { Trans, useLingui } from "@lingui/react/macro";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { useRef } from "react";
import { LuEllipsis, LuListPlus, LuPencil, LuX } from "react-icons/lu";
import type { SidebarProjectGroup } from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal/schema";
import {
	projectGroupDropId,
	useDashboardSidebarDnd,
} from "../../hooks/useSidebarDnd";
import { useDashboardSidebarProjectGroups } from "../../providers/DashboardSidebarProjectGroupsProvider";
import { DashboardSidebarSectionHeader } from "../DashboardSidebarSectionHeader";

interface DashboardSidebarProjectGroupHeaderProps {
	group: SidebarProjectGroup;
}

/** Header of a user-made section of projects: collapse, rename, remove. */
export function DashboardSidebarProjectGroupHeader({
	group,
}: DashboardSidebarProjectGroupHeaderProps) {
	const { t } = useLingui();
	const {
		canCreateGroup,
		requestCreateGroup,
		requestRenameGroup,
		removeGroup,
		toggleGroupCollapsed,
	} = useDashboardSidebarProjectGroups();
	const { activeType } = useDashboardSidebarDnd();
	const { setNodeRef, isOver } = useDroppable({
		id: projectGroupDropId(group.id),
		disabled: activeType !== "project",
	});
	const groupName = group.name;
	// A dialog takes focus when an item opens one; any other close gives focus
	// back to the trigger.
	const opensDialogRef = useRef(false);
	const openDialog = (open: () => void) => {
		opensDialogRef.current = true;
		open();
	};

	return (
		<DashboardSidebarSectionHeader
			headerRef={setNodeRef}
			label={groupName}
			isCollapsed={group.isCollapsed}
			onToggle={() => toggleGroupCollapsed(group.id)}
			className={isOver ? "rounded-md bg-fill-hover" : undefined}
		>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<button
						type="button"
						aria-label={t({ message: `Options for ${groupName}` })}
						onClick={(event) => event.stopPropagation()}
						onKeyDown={(event) => event.stopPropagation()}
						className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-[opacity,color,background-color] hover:bg-fill-hover hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
					>
						<LuEllipsis className="size-3.5" />
					</button>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="end"
					onCloseAutoFocus={(event) => {
						if (opensDialogRef.current) event.preventDefault();
						opensDialogRef.current = false;
					}}
					onClick={(event) => event.stopPropagation()}
					onKeyDown={(event) => event.stopPropagation()}
				>
					<DropdownMenuItem
						onSelect={() => openDialog(() => requestRenameGroup(group.id))}
					>
						<LuPencil className="size-4" />
						<Trans>Rename</Trans>
					</DropdownMenuItem>
					<DropdownMenuItem
						disabled={!canCreateGroup}
						onSelect={() => openDialog(() => requestCreateGroup())}
					>
						<LuListPlus className="size-4" />
						<Trans>New section</Trans>
					</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuItem onSelect={() => removeGroup(group.id)}>
						<LuX className="size-4" />
						<Trans>Remove section</Trans>
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
		</DashboardSidebarSectionHeader>
	);
}
