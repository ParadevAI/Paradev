import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useSidebarTopOverlay } from "../../providers/SidebarTopOverlayProvider";

interface SidebarTopOverlayProps {
	children: ReactNode;
	className?: string;
}

/**
 * A strip that takes no height in the list. With a slot it covers the Search
 * row of the header; without one it floats over the top of the scroller.
 */
export function SidebarTopOverlay({
	children,
	className,
}: SidebarTopOverlayProps) {
	const slot = useSidebarTopOverlay()?.slot ?? null;
	if (slot) {
		return createPortal(
			<div className="absolute inset-x-0 bottom-2">{children}</div>,
			slot,
		);
	}
	return (
		// -mb-3 cancels the `mt-3 first:mt-0` the lane list gains once it is
		// no longer the scroller's first child.
		<div className={cn("-mb-3 sticky top-0 h-0 w-full", className)}>
			{children}
		</div>
	);
}
