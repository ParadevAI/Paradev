/** A new chat the list has not shown. A list an asleep box fails while its wake runs is not stuck. */
export function freshChatStuck({
	listFailed,
	unreachable,
	waking,
}: {
	listFailed: boolean;
	unreachable: boolean;
	waking: boolean;
}): boolean {
	return (listFailed && !waking) || unreachable;
}
