import type {
	SidebarLaneKey,
	SidebarLaneSide,
} from "renderer/stores/sidebar-lane-order";

export interface LaneDropPosition {
	lane: SidebarLaneKey;
	side: SidebarLaneSide;
}

interface LaneSpan {
	lane: SidebarLaneKey;
	top: number;
	bottom: number;
}

/**
 * Where a dragged lane lands for a pointer at `pointerY`: before or after
 * the lane under the pointer, or the closest lane when it is over none.
 * Null when the drop would leave the order as it is.
 */
export function laneDropPosition({
	pointerY,
	lanes,
	dragged,
}: {
	pointerY: number;
	lanes: LaneSpan[];
	dragged: SidebarLaneKey;
}): LaneDropPosition | null {
	const ordered = [...lanes].sort((a, b) => a.top - b.top);
	const draggedIndex = ordered.findIndex((span) => span.lane === dragged);
	if (draggedIndex === -1) return null;

	let targetIndex = -1;
	let closest = Number.POSITIVE_INFINITY;
	for (const [index, span] of ordered.entries()) {
		const distance = Math.max(span.top - pointerY, pointerY - span.bottom, 0);
		if (distance < closest) {
			closest = distance;
			targetIndex = index;
		}
	}
	const target = ordered[targetIndex];
	if (!target || targetIndex === draggedIndex) return null;

	const side = pointerY < (target.top + target.bottom) / 2 ? "before" : "after";
	const landingIndex = side === "before" ? targetIndex : targetIndex + 1;
	if (landingIndex === draggedIndex || landingIndex === draggedIndex + 1) {
		return null;
	}
	return { lane: target.lane, side };
}
