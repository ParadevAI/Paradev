import { Trans, useLingui } from "@lingui/react/macro";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { type ReactNode, type Ref, useRef } from "react";
import { LuEllipsis, LuEye, LuListPlus, LuPencil, LuX } from "react-icons/lu";
import { DashboardSidebarSectionHeader } from "../../../../../DashboardSidebarSectionHeader";

interface CustomLaneHeaderViewProps {
	laneName: string;
	isCollapsed: boolean;
	/** A dragged project, workspace or session is over the header. */
	isDropTarget: boolean;
	/** Shown in place of the hidden rows' own indicators while collapsed. */
	statusIndicator?: ReactNode;
	canCreateLane: boolean;
	headerRef?: Ref<HTMLDivElement>;
	onToggleCollapse: () => void;
	onRename: () => void;
	onCreateLane: () => void;
	onMarkAllRead: () => void;
	onRemove: () => void;
}

export function CustomLaneHeaderView({
	laneName,
	isCollapsed,
	isDropTarget,
	statusIndicator,
	canCreateLane,
	headerRef,
	onToggleCollapse,
	onRename,
	onCreateLane,
	onMarkAllRead,
	onRemove,
}: CustomLaneHeaderViewProps) {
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
			label={laneName}
			isCollapsed={isCollapsed}
			onToggle={onToggleCollapse}
			className={isDropTarget ? "rounded-md bg-fill-hover" : undefined}
		>
			{statusIndicator && (
				<span className="flex size-4 shrink-0 items-center justify-center">
					{statusIndicator}
				</span>
			)}
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<button
						type="button"
						aria-label={t({ message: `Options for ${laneName}` })}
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
					<DropdownMenuItem onSelect={onMarkAllRead}>
						<LuEye className="size-4" />
						<Trans>Mark all as read</Trans>
					</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuItem onSelect={() => openDialog(onRename)}>
						<LuPencil className="size-4" />
						<Trans>Rename</Trans>
					</DropdownMenuItem>
					<DropdownMenuItem
						disabled={!canCreateLane}
						onSelect={() => openDialog(onCreateLane)}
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
