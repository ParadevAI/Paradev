export function freshChatStuck({
	listFailed,
	unreachable,
	timedOut,
}: {
	listFailed: boolean;
	unreachable: boolean;
	timedOut: boolean;
}): boolean {
	return listFailed || unreachable || timedOut;
}
