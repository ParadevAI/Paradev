import { useLingui } from "@lingui/react/macro";
import { dropZoneId, PINNED_CONTAINER } from "../../../../hooks/useSidebarDnd";
import { SidebarDropZone } from "../../../SidebarDropZone";

/**
 * Zero height in the list, stuck to the top of the scroller so it stays
 * reachable however far the list is scrolled and wherever the Pinned lane
 * sits in the lane order.
 */
export function PinnedFloatingDropZone() {
	const { t } = useLingui();
	return (
		// -mb-3 cancels the `mt-3 first:mt-0` the next lane gains once it is
		// no longer the scroller's first child — otherwise the float still
		// nudges the list by that margin.
		<div className="-mb-3 sticky top-0 z-20 h-0">
			<div className="bg-sidebar/90 py-1 backdrop-blur-sm dark:bg-muted/90">
				<SidebarDropZone
					dropZoneId={dropZoneId(PINNED_CONTAINER)}
					label={t({
						message: "Drop to pin",
					})}
				/>
			</div>
		</div>
	);
}
