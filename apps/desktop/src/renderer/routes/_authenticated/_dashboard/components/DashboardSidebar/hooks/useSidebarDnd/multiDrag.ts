/**
 * Lands a multi-row drag: the rows that travelled with the dragged row leave
 * their old slots and the whole block takes the dragged row's landing slot,
 * in the order the rows had before the drag.
 */
export function gatherBlockAtDrop<Id>(
	list: readonly Id[],
	activeId: Id,
	blockInVisualOrder: readonly Id[],
): Id[] {
	const block = new Set(blockInVisualOrder);
	const gathered: Id[] = [];
	for (const id of list) {
		if (id === activeId) gathered.push(...blockInVisualOrder);
		else if (!block.has(id)) gathered.push(id);
	}
	return gathered;
}

/** The dragged row's list once the rows travelling with it are lifted out. */
export function withoutFollowers<Id>(
	list: readonly Id[],
	activeId: Id,
	blockInVisualOrder: readonly Id[],
): Id[] {
	const block = new Set(blockInVisualOrder);
	return list.filter((id) => id === activeId || !block.has(id));
}
