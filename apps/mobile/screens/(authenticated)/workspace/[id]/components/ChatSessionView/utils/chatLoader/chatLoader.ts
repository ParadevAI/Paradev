export function chatLoader({
	rows,
	drawn,
	shown,
	loading,
	afterWake,
}: {
	rows: number;
	drawn: boolean;
	shown: boolean;
	loading: boolean;
	afterWake: boolean;
}): { hidden: boolean; empty: boolean; loading: boolean } {
	const hidden = rows > 0 && (!drawn || (afterWake && loading && !shown));
	return { hidden, empty: rows === 0 || hidden, loading: loading || hidden };
}
