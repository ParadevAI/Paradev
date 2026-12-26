export function sessionsListed(list: {
	ready: boolean;
	failed: boolean;
	empty: boolean;
	settling: boolean;
}): boolean {
	return list.ready && !list.failed && !(list.empty && list.settling);
}
