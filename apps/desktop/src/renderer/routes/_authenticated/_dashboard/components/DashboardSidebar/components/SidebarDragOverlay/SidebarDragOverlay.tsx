import { useLingui } from "@lingui/react/macro";
import { LuGripVertical } from "react-icons/lu";
import type {
	SidebarBuiltinLaneKey,
	SidebarLaneKey,
} from "renderer/stores/sidebar-lane-order";
import { PROJECT_COLOR_DEFAULT } from "shared/constants/project-colors";
import type {
	DashboardSidebarSection,
	DashboardSidebarWorkspace,
} from "../../types";
import { DashboardSidebarWorkspaceItem } from "../DashboardSidebarWorkspaceItem";

type ActiveItem =
	| { type: "lane"; lane: SidebarLaneKey; customName: string | null }
	| { type: "workspace"; workspace: DashboardSidebarWorkspace; count: number }
	| { type: "section"; section: DashboardSidebarSection };

interface SidebarDragOverlayProps {
	activeItem: ActiveItem | null;
	/** Predicted section color at the current drop position (workspace drags). */
	accentColor?: string | null;
}

export function SidebarDragOverlay({
	activeItem,
	accentColor,
}: SidebarDragOverlayProps) {
	const { t } = useLingui();
	if (!activeItem) return null;

	if (activeItem.type === "lane") {
		const labels: Record<SidebarBuiltinLaneKey, string> = {
			pinned: t({ message: "Pinned" }),
			workspaces: t({ message: "Projects" }),
			sessions: t({ message: "Sessions" }),
		};
		return (
			<div className="flex h-7 w-full items-center pl-4 pr-2 text-[10px] font-semibold uppercase tracking-[0.075em] text-muted-foreground">
				<span className="min-w-0 truncate">
					{activeItem.customName ??
						labels[activeItem.lane as SidebarBuiltinLaneKey]}
				</span>
			</div>
		);
	}

	// Transparent on purpose (both branches): the sidebar surface comes from
	// window vibrancy, so an opaque bg renders as a solid slab under the
	// dragged row.
	if (activeItem.type === "workspace") {
		const isBlock = activeItem.count > 1;
		return (
			<div
				className="relative"
				style={{
					boxShadow: accentColor ? `inset 3px 0 ${accentColor}` : undefined,
				}}
			>
				{isBlock && (
					<>
						<div className="absolute inset-x-3.5 -bottom-1.5 h-7 rounded-md bg-fill-selected opacity-50" />
						<div className="absolute inset-x-2.5 -bottom-0.5 h-7 rounded-md bg-fill-selected" />
					</>
				)}
				<div className="relative">
					<DashboardSidebarWorkspaceItem
						workspace={activeItem.workspace}
						isSelected={isBlock}
					/>
				</div>
				{isBlock && (
					<span className="absolute -top-1.5 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-medium tabular-nums text-primary-foreground">
						{activeItem.count}
					</span>
				)}
			</div>
		);
	}

	const { section } = activeItem;
	const hasColor =
		section.color != null && section.color !== PROJECT_COLOR_DEFAULT;

	return (
		<div
			style={{
				boxShadow: hasColor
					? `inset 3px 0 ${section.color}`
					: "inset 2px 0 var(--color-border)",
			}}
		>
			<div className="flex min-h-8 w-full items-center gap-1.5 pl-0.5 pr-2 py-1.5 text-[11px] font-medium text-muted-foreground">
				<div className="flex shrink-0 items-center justify-center w-5 h-5 opacity-60">
					<LuGripVertical className="size-3" />
				</div>
				<span className="truncate">{section.name}</span>
				<span className="text-[10px] font-normal tabular-nums shrink-0">
					({section.workspaces.length})
				</span>
			</div>
		</div>
	);
}
