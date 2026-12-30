/** What the App can use now: a suspended installation keeps its repositories, but nothing can clone them. */
export function activeGithub<
	Installation extends { id: string; suspended: boolean },
	Repository extends { installationId: string },
>(
	allInstallations: readonly Installation[],
	allRepositories: readonly Repository[],
): { installations: Installation[]; repositories: Repository[] } {
	const installations = allInstallations.filter((row) => !row.suspended);
	const activeIds = new Set(installations.map((row) => row.id));
	return {
		installations,
		repositories: allRepositories.filter((row) =>
			activeIds.has(row.installationId),
		),
	};
}
