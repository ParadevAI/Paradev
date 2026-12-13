import { PinDropTarget } from "../../../PinDropTarget";
import { SidebarTopOverlay } from "../../../SidebarTopOverlay";

/**
 * Zero height in the list and always at the top of the sidebar, so it stays
 * reachable however far the list is scrolled and wherever the Pinned lane
 * sits in the lane order.
 */
export function PinnedFloatingDropZone() {
	return (
		<SidebarTopOverlay className="z-20">
			<div className="py-1">
				<PinDropTarget overClassName="bg-sidebar dark:bg-muted" />
			</div>
		</SidebarTopOverlay>
	);
}
