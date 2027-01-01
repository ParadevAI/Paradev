export type TurnChangeTotals = {
	changedCount: number;
	additions: number;
	deletions: number;
};

/** What the running turn's chip counts, or null when it has nothing to show. */
export function turnChangeTotals(
	changes:
		| {
				files: readonly {
					additions: number | null;
					deletions: number | null;
				}[];
		  }
		| null
		| undefined,
): TurnChangeTotals | null {
	if (!changes || changes.files.length === 0) return null;
	let additions = 0;
	let deletions = 0;
	for (const file of changes.files) {
		additions += file.additions ?? 0;
		deletions += file.deletions ?? 0;
	}
	return { changedCount: changes.files.length, additions, deletions };
}
