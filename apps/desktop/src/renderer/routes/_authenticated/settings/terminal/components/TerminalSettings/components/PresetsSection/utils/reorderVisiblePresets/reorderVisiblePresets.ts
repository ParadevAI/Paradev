export function reorderVisiblePresets<T extends { id: string }>(
	rows: T[],
	visibleIds: ReadonlySet<string>,
	from: number,
	to: number,
): T[] {
	const visible = rows.filter((row) => visibleIds.has(row.id));
	if (!visible[from] || !visible[to] || from === to) return rows;
	const [moved] = visible.splice(from, 1);
	visible.splice(to, 0, moved);
	let index = 0;
	return rows.map((row) => (visibleIds.has(row.id) ? visible[index++] : row));
}
