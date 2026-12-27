interface LaneListShiftInput {
	pickupTop: number;
	slotTop: number;
	listTop: number;
	listBottom: number;
	viewTop: number;
	viewBottom: number;
}

/** The distance that puts the dragged lane's folded slot back under its ghost, with the list kept in view. */
export function laneListShift({
	pickupTop,
	slotTop,
	listTop,
	listBottom,
	viewTop,
	viewBottom,
}: LaneListShiftInput): number {
	const min = viewTop - listTop;
	const max = Math.max(min, viewBottom - listBottom);
	return Math.min(max, Math.max(min, pickupTop - slotTop));
}
