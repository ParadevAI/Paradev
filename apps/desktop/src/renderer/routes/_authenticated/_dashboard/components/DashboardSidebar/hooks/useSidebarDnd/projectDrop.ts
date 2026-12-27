/**
 * Index for a project dropped on a project of another section. Rows of the
 * target section do not shift during the drag, so the side of the target
 * the dragged row is on decides before or after.
 */
export function crossGroupDropIndex({
	oldIndex,
	newIndex,
	isBelowTarget,
}: {
	oldIndex: number;
	newIndex: number;
	isBelowTarget: boolean;
}): number {
	if (oldIndex < newIndex) return isBelowTarget ? newIndex : newIndex - 1;
	return isBelowTarget ? newIndex + 1 : newIndex;
}
