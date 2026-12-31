/**
 * The picked repositories in the order picked, the primary first, and the rows
 * to show: the picked ones lead, then the rest that match the search.
 */
export function arrangeRepositories<T extends { id: string; fullName: string }>(
	repositories: readonly T[],
	selectedIds: readonly string[],
	search: string,
): { selected: T[]; shown: T[] } {
	const wanted = search.trim().toLowerCase();
	const selected = selectedIds.flatMap(
		(id) => repositories.find((repository) => repository.id === id) ?? [],
	);
	const rest = repositories.filter(
		(repository) =>
			!selectedIds.includes(repository.id) &&
			repository.fullName.toLowerCase().includes(wanted),
	);
	return { selected, shown: [...selected, ...rest] };
}
