export interface CloudProject {
	/** The repository's full name, lower case. */
	id: string;
	name: string;
	iconUrl: string;
}

interface RepositoryEnvironment {
	repositories?: ReadonlyArray<{
		fullName: string;
		owner: string;
		name: string;
	}> | null;
}

/**
 * The projects a cloud workspace can start on from a phone: the repository
 * each environment opens. A repository with no environment is absent because
 * only desktop can create one.
 */
export function cloudProjects(
	environments: readonly RepositoryEnvironment[],
): CloudProject[] {
	const byId = new Map<string, CloudProject>();
	for (const environment of environments) {
		const repository = environment.repositories?.[0];
		if (!repository) continue;
		const id = repository.fullName.toLowerCase();
		if (byId.has(id)) continue;
		byId.set(id, {
			id,
			name: repository.name,
			iconUrl: `https://github.com/${repository.owner}.png?size=64`,
		});
	}
	return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}
