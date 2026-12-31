export function matchBranches(
	page: {
		defaultBranch: string | null;
		items: ReadonlyArray<{ name: string }>;
	} | null,
	query: string,
	limit: number,
): { defaultBranch: string | null; branches: string[] } {
	const wanted = query.toLowerCase();
	const matches = (name: string) => name.toLowerCase().includes(wanted);
	const defaultBranch = page?.defaultBranch ?? null;
	return {
		defaultBranch:
			defaultBranch !== null && matches(defaultBranch) ? defaultBranch : null,
		branches: (page?.items ?? [])
			.map((branch) => branch.name)
			.filter((name) => name !== defaultBranch && matches(name))
			.slice(0, limit),
	};
}
