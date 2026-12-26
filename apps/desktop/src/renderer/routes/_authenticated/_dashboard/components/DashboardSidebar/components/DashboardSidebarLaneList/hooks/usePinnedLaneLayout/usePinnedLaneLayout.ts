import { useState } from "react";
import { useDashboardSidebarDnd } from "../../../../hooks/useSidebarDnd";

/**
 * Where the expanded Pinned lane renders. With nothing pinned, the drop
 * target must not appear in-flow at pickup: mounting a header and drop zone
 * above the dragged row shifts it under the pointer, and when the sidebar
 * has no scroll room for dnd-kit to compensate the ghost sits that far off
 * the cursor for the whole drag. The target floats at the top of the
 * scroller instead. A drag that started with pins keeps the in-flow lane
 * even after its last row transfers out, so the layout under the pointer
 * holds still.
 */
export function usePinnedLaneLayout(hasPinnedPages: boolean) {
	const { pinnedItems, activeType } = useDashboardSidebarDnd();
	const isDraggingWorkspace = activeType === "workspace";
	const hasPinnedItems = pinnedItems.length > 0;
	// Captured once per drag, on the render where the drag flag flips: items
	// or pages that change mid-drag must not mount or unmount the lane under
	// the pointer.
	const snapshotPickup = () => ({
		isDraggingWorkspace,
		empty: isDraggingWorkspace && !hasPinnedItems,
		hasPinnedPages,
	});
	const [pickup, setPickup] = useState(snapshotPickup);
	if (pickup.isDraggingWorkspace !== isDraggingWorkspace) {
		setPickup(snapshotPickup());
	}
	const showsPinnedPages = isDraggingWorkspace
		? pickup.hasPinnedPages
		: hasPinnedPages;
	// Kept after the hovered row transfers in: the lane may sit far below
	// the float, and mounting it then leaves the row's home rows under the
	// pointer, which transfers the row straight back.
	const isFloatingDropZone = pickup.empty;
	const isLaneMounted = isFloatingDropZone
		? showsPinnedPages
		: hasPinnedItems || isDraggingWorkspace || hasPinnedPages;

	return {
		isFloatingDropZone,
		isLaneMounted,
		showsPinnedPages,
		/** An empty in-flow lane shows the target where its rows would be. */
		showsInlineDropZone:
			!hasPinnedItems && isDraggingWorkspace && !isFloatingDropZone,
	};
}
