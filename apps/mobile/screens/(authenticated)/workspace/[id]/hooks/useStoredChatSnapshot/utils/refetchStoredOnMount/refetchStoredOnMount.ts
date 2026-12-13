/** A copy read before the screen opened is read again: a box that syncs pushes a running chat as it goes. One read since then is current. */
export function refetchStoredOnMount(
	dataUpdatedAt: number,
	openedAt: number,
): "always" | false {
	return dataUpdatedAt < openedAt ? "always" : false;
}
