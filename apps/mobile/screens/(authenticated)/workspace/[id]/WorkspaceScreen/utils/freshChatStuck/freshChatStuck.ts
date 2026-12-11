/** A new chat the list has not shown. A list an asleep box fails while its wake runs is not stuck, unless the wake failed. */
export function freshChatStuck({
	listFailed,
	unreachable,
	waking,
	wakeFailed,
}: {
	listFailed: boolean;
	unreachable: boolean;
	waking: boolean;
	wakeFailed: boolean;
}): boolean {
	return (listFailed && (!waking || wakeFailed)) || unreachable;
}
