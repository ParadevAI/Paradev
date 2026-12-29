const MAX_CHECK_PAGES = 20;

export function checkRollupCursor(
	seen: Set<string>,
	number: number,
	cursor: string | null,
): string {
	if (!cursor) throw new Error(`Missing check-rollup cursor for PR #${number}`);
	if (seen.has(cursor))
		throw new Error(`Check-rollup cursor repeated for PR #${number}`);
	if (seen.size >= MAX_CHECK_PAGES - 1) {
		throw new Error(
			`Check rollup ran past ${MAX_CHECK_PAGES} pages for PR #${number}`,
		);
	}
	seen.add(cursor);
	return cursor;
}
