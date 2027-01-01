export const MAX_ENVIRONMENT_REPOSITORIES = 20;

export interface SelectableEnvironment {
	id: string;
	name: string;
	repositories?: ReadonlyArray<unknown> | null;
}

/** Environments a workspace can start from: those that carry repositories. */
export function startableCloudEnvironments<T extends SelectableEnvironment>(
	environments: T[],
): T[] {
	return environments.filter(
		(environment) => (environment.repositories ?? []).length > 0,
	);
}

type RepositoryEnvironment = {
	repositories?: ReadonlyArray<{ fullName: string }> | null;
};

/** Whether a cloud workspace started from `environment` opens `repositoryFullName`. */
export function environmentOpensRepository(
	environment: RepositoryEnvironment,
	repositoryFullName: string,
): boolean {
	const wanted = repositoryFullName.toLowerCase();
	return (environment.repositories ?? []).some(
		(repo) => repo.fullName.toLowerCase() === wanted,
	);
}

/** The environments a cloud workspace of `repositoryFullName` can start in. */
export function environmentsForRepository<T extends RepositoryEnvironment>(
	environments: T[],
	repositoryFullName: string,
): T[] {
	return environments.filter((environment) =>
		environmentOpensRepository(environment, repositoryFullName),
	);
}

/**
 * The environment a cloud workspace starts from, by id (names change and can
 * differ only by case); undefined on a miss, so each caller phrases that
 * failure itself. Nothing requested takes the only environment that carries
 * repositories, never a guess among several.
 */
export function selectCloudEnvironment<T extends SelectableEnvironment>(
	environments: T[],
	requested: string | undefined,
): T | undefined {
	if (requested === undefined) {
		const startable = startableCloudEnvironments(environments);
		return startable.length === 1 ? startable[0] : undefined;
	}
	const wanted = requested.trim();
	return environments.find((environment) => environment.id === wanted);
}

/** How a hint lists environments: the id to pass, then the name to recognize it by. */
export function describeEnvironments(
	environments: ReadonlyArray<SelectableEnvironment>,
): string {
	return environments
		.map((environment) => `${environment.id} (${environment.name})`)
		.join(", ");
}

interface GroupableEnvironment {
	projectIds?: readonly string[] | null;
	repositories?: ReadonlyArray<{ fullName: string }> | null;
}

/**
 * Splits environments into those for the project and the rest. An environment
 * is for the project when it is linked to it, or when it opens on the
 * project's repository, which is how a teammate's checkout of the same
 * repository finds it.
 */
export function groupEnvironmentsForProject<T extends GroupableEnvironment>({
	environments,
	projectId,
	repositoryFullName,
}: {
	environments: readonly T[];
	projectId: string | null;
	repositoryFullName: string | null;
}): { linked: T[]; other: T[] } {
	const repository = repositoryFullName?.toLowerCase() ?? null;
	const linked: T[] = [];
	const other: T[] = [];
	for (const environment of environments) {
		const isLinked =
			(projectId !== null && !!environment.projectIds?.includes(projectId)) ||
			(repository !== null &&
				environment.repositories?.[0]?.fullName.toLowerCase() === repository);
		(isLinked ? linked : other).push(environment);
	}
	return { linked, other };
}
