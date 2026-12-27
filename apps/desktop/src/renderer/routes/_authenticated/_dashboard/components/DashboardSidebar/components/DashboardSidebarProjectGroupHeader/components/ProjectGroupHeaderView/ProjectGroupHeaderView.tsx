import { Trans, useLingui } from "@lingui/react/macro";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { type Ref, useRef } from "react";
import { LuEllipsis, LuListPlus, LuPencil, LuX } from "react-icons/lu";
import { DashboardSidebarSectionHeader } from "../../../DashboardSidebarSectionHeader";

interface ProjectGroupHeaderViewProps {
	groupName: string;
	isCollapsed: boolean;
	/** A dragged project is over the header. */
	isDropTarget: boolean;
	canCreateGroup: boolean;
	headerRef?: Ref<HTMLDivElement>;
	onToggleCollapse: () => void;
	onRename: () => void;
	onCreateGroup: () => void;
	onRemove: () => void;
}

export function ProjectGroupHeaderView({
	groupName,
	isCollapsed,
	isDropTarget,
	canCreateGroup,
	headerRef,
	onToggleCollapse,
	onRename,
	onCreateGroup,
	onRemove,
}: ProjectGroupHeaderViewProps) {
	const { t } = useLingui();
	// A dialog takes focus when an item opens one; any other close gives focus
	// back to the trigger.
	const opensDialogRef = useRef(false);
	const openDialog = (open: () => void) => {
		opensDialogRef.current = true;
		open();
	};

	return (
		<DashboardSidebarSectionHeader
			headerRef={headerRef}
			label={groupName}
			isCollapsed={isCollapsed}
			onToggle={onToggleCollapse}
			className={isDropTarget ? "rounded-md bg-fill-hover" : undefined}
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
					<DropdownMenuItem onSelect={() => openDialog(onRename)}>
						<LuPencil className="size-4" />
						<Trans>Rename</Trans>
					</DropdownMenuItem>
					<DropdownMenuItem
						disabled={!canCreateGroup}
						onSelect={() => openDialog(onCreateGroup)}
					>
						<LuListPlus className="size-4" />
						<Trans>New section</Trans>
					</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuItem onSelect={onRemove}>
						<LuX className="size-4" />
						<Trans>Remove section</Trans>
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
		</DashboardSidebarSectionHeader>
	);
}
