/** A create whose answer was lost may still have written its row: the list refetched after it decides. */
export function committedDespiteError<Row extends { id: string }>(
	rows: Row[] | undefined,
	id: string,
	error: unknown,
): Row {
	const row = rows?.find((candidate) => candidate.id === id);
	if (!row) throw error;
	return row;
}
