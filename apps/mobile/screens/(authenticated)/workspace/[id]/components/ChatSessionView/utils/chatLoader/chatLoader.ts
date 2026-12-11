export function chatLoader({
	rows,
	drawn,
	shown,
	loading,
	fresh = false,
}: {
	rows: number;
	drawn: boolean;
	shown: boolean;
	loading: boolean;
	fresh?: boolean;
}): { hidden: boolean; empty: boolean; loading: boolean } {
	const hidden = rows > 0 && !drawn;
	return {
		hidden,
		empty: rows === 0 || hidden,
		loading: (loading && !(fresh && rows === 0 && !shown)) || hidden,
	};
}
