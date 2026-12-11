export function freshChatStuck({
	listFailed,
	unreachable,
}: {
	listFailed: boolean;
	unreachable: boolean;
}): boolean {
	return listFailed || unreachable;
}
