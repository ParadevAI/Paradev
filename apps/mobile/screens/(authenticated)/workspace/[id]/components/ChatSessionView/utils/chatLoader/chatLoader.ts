export function chatLoader({
	rows,
	shown,
	loading,
	fresh = false,
}: {
	rows: number;
	shown: boolean;
	loading: boolean;
	fresh?: boolean;
}): { empty: boolean; loading: boolean } {
	return {
		empty: rows === 0,
		loading: loading && !(fresh && rows === 0 && !shown),
	};
}
