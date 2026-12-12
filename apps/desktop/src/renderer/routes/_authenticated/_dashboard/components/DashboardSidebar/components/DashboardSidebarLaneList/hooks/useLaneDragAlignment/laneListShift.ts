interface LaneListShiftInput {
	pickupTop: number;
	slotTop: number;
	listTop: number;
	listBottom: number;
	viewTop: number;
	viewBottom: number;
}

/** The distance that puts the dragged lane's folded slot back under its ghost, with no gap between the list and the view. */
export function laneListShift({
	pickupTop,
	slotTop,
	listTop,
	listBottom,
	viewTop,
	viewBottom,
}: LaneListShiftInput): number {
	const topAtViewTop = viewTop - listTop;
	const bottomAtViewBottom = viewBottom - listBottom;
	// A list taller than the view must fill it; a shorter one must stay in it.
	const min = Math.min(topAtViewTop, bottomAtViewBottom);
	const max = Math.max(topAtViewTop, bottomAtViewBottom);
	return Math.min(max, Math.max(min, pickupTop - slotTop));
}
