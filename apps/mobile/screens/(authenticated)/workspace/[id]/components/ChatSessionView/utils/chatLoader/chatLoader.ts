export function chatLoader({
	rows,
	drawn,
	loading,
	afterWake,
}: {
	rows: number;
	drawn: boolean;
	loading: boolean;
	afterWake: boolean;
}): { hidden: boolean; empty: boolean; loading: boolean } {
	const hidden = rows > 0 && (!drawn || (afterWake && loading));
	return { hidden, empty: rows === 0 || hidden, loading: loading || hidden };
}
