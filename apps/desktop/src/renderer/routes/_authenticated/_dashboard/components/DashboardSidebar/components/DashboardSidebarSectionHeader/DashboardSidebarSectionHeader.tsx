import { cn } from "@superset/ui/utils";
import type { KeyboardEvent, ReactNode, Ref, SyntheticEvent } from "react";
import { HiChevronRight } from "react-icons/hi2";
import type { SidebarSectionKey } from "renderer/stores/sidebar-sections-collapse";
import { useSidebarSectionsCollapseStore } from "renderer/stores/sidebar-sections-collapse";
import { getBlockedDragProps } from "../../hooks/useBlockedDragNotice";
import { useSidebarLaneDragHandle } from "../SortableSidebarLane";

type DashboardSidebarSectionHeaderCollapse =
	| { section: SidebarSectionKey; isCollapsed?: never; onToggle?: never }
	| { section?: never; isCollapsed: boolean; onToggle: () => void };

type DashboardSidebarSectionHeaderProps =
	DashboardSidebarSectionHeaderCollapse & {
		label: string;
		/**
		 * Omit the label, chevron, and spacer so a child control can take the
		 * whole row (the Projects header's expanded filter input). The strip
		 * still toggles the section on click, so that control must stopPropagation.
		 */
		labelHidden?: boolean;
		/** Right-aligned actions; they must stopPropagation on click/keydown so they don't toggle the collapse. */
		children?: ReactNode;
		className?: string;
		headerRef?: Ref<HTMLDivElement>;
	};

/**
 * Top-level section header strip (Pinned / Sessions / Projects). The whole
 * strip toggles the section's persisted collapse state and is the drag
 * handle that reorders the section among the others (Alt+ArrowUp/Down from
 * the keyboard); a user-made lane uses it too. The chevron stays
 * visible while collapsed — it's the only cue that the rows below are hidden
 * rather than missing (GH #6009).
 */
export function DashboardSidebarSectionHeader({
	label,
	section,
	isCollapsed: controlledIsCollapsed,
	onToggle,
	labelHidden = false,
	children,
	className,
	headerRef,
}: DashboardSidebarSectionHeaderProps) {
	const storedIsCollapsed = useSidebarSectionsCollapseStore((s) =>
		section ? s.collapsed[section] : false,
	);
	const toggleStored = useSidebarSectionsCollapseStore((s) => s.toggle);
	const isCollapsed = section ? storedIsCollapsed : controlledIsCollapsed;
	const toggle = () => (section ? toggleStored(section) : onToggle());
	const dragHandle = useSidebarLaneDragHandle();
	const moveWithKeyboard = (event: KeyboardEvent<HTMLDivElement>) => {
		if (!dragHandle || dragHandle.isBlocked) return;
		const header = event.currentTarget;
		dragHandle.move(event.key === "ArrowUp" ? -1 : 1);
		// The lane's node moves in the list, which drops focus.
		requestAnimationFrame(() => header.focus());
	};
	const laneDragListeners = Object.fromEntries(
		Object.entries(dragHandle?.listeners ?? {}).map(([name, start]) => [
			name,
			(event: SyntheticEvent) => {
				if (!(event.target as Element).closest("button, input")) start(event);
			},
		]),
	);
	const blockedDragProps = getBlockedDragProps(dragHandle?.isBlocked ?? false);

	return (
		// biome-ignore lint/a11y/useSemanticElements: can't be a native <button> — it may nest action buttons
		<div
			ref={headerRef}
			role="button"
			tabIndex={0}
			// The visible label is the accessible name; keep it when the label is
			// hidden so the toggle is never an unnamed button.
			aria-label={label}
			{...laneDragListeners}
			onClick={toggle}
			onKeyDown={(event) => {
				if (
					event.altKey &&
					event.target === event.currentTarget &&
					(event.key === "ArrowUp" || event.key === "ArrowDown")
				) {
					event.preventDefault();
					moveWithKeyboard(event);
					return;
				}
				if (event.key === "Enter" || event.key === " ") {
					event.preventDefault();
					toggle();
				}
			}}
			className={cn(
				"group flex h-7 w-full shrink-0 items-center gap-1.5 pl-4 pr-2 text-[10px] font-semibold uppercase tracking-[0.075em] text-muted-foreground transition-colors",
				className,
			)}
		>
			{!labelHidden && (
				<>
					<span className="min-w-0 truncate text-left" {...blockedDragProps}>
						{label}
					</span>
					<HiChevronRight
						{...blockedDragProps}
						className={cn(
							"size-3 shrink-0 text-muted-foreground transition-[opacity,transform] duration-150",
							isCollapsed
								? "opacity-100"
								: "rotate-90 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
						)}
					/>
					<div className="min-w-0 flex-1" {...blockedDragProps} />
				</>
			)}
			{children}
		</div>
	);
}
