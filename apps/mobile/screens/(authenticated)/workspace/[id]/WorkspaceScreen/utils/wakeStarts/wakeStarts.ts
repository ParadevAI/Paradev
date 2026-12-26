export function wakeStarts({
	wakingFromIdle,
	wakeSettling,
}: {
	wakingFromIdle: boolean;
	wakeSettling: boolean;
}): boolean {
	return wakingFromIdle && !wakeSettling;
}
