import { useLingui } from "@lingui/react/macro";
import { dropZoneId, PINNED_CONTAINER } from "../../../../hooks/useSidebarDnd";
import { SidebarDropZone } from "../../../SidebarDropZone";
import { SidebarTopOverlay } from "../../../SidebarTopOverlay";

/**
 * Zero height in the list and always at the top of the sidebar, so it stays
 * reachable however far the list is scrolled and wherever the Pinned lane
 * sits in the lane order.
 */
export function PinnedFloatingDropZone() {
	const { t } = useLingui();
	return (
		<SidebarTopOverlay className="z-20">
			<div className="bg-sidebar/90 py-1 backdrop-blur-sm dark:bg-muted/90">
				<SidebarDropZone
					dropZoneId={dropZoneId(PINNED_CONTAINER)}
					label={t({
						message: "Drop to pin",
					})}
				/>
			</div>
		</SidebarTopOverlay>
	);
}
