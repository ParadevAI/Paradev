/**
 * Side of a custom lane row a drop lands on. A row of the same lane shifts
 * during the drag, so it lands where the list made room; a row from elsewhere
 * does not, so the half of the target the dragged row's centre is in decides.
 */
export function laneRowPosition({
	fromIndex,
	toIndex,
	isBelowTarget,
}: {
	/** -1 when the dragged row is not in the lane. */
	fromIndex: number;
	toIndex: number;
	isBelowTarget: boolean;
}): "before" | "after" {
	if (fromIndex === -1) return isBelowTarget ? "after" : "before";
	return fromIndex < toIndex ? "after" : "before";
}
