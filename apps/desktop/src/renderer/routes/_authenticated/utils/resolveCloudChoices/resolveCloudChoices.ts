import { groupEnvironmentsForProject } from "@superset/shared/cloud-environments";
import {
	type CloudCreateChoice,
	latestCloudChoice,
	NO_PROJECT_KEY,
} from "renderer/stores/workspace-create-defaults";

interface ResolvableEnvironment {
	id: string;
	projectIds?: readonly string[] | null;
	repositories?: ReadonlyArray<{ fullName: string }> | null;
}

/**
 * What the cloud pills show for a project. A project gets the environment
 * last used with it, else its first linked environment. Without a
 * project it gets the newest environment used anywhere. An unlinked project
 * never inherits another project's environment: that would clone the wrong
 * repository.
 */
export function resolveCloudChoices<T extends ResolvableEnvironment>({
	environments,
	projectId,
	repositoryFullName,
	choices,
}: {
	environments: readonly T[];
	projectId: string | null;
	repositoryFullName: string | null;
	choices: Record<string, CloudCreateChoice>;
}): {
	linked: T[];
	other: T[];
	environment: T | null;
} {
	const remembered = choices[projectId ?? NO_PROJECT_KEY];
	const byId = new Map(environments.map((row) => [row.id, row]));
	const { linked, other } = projectId
		? groupEnvironmentsForProject({
				environments,
				projectId,
				repositoryFullName,
			})
		: { linked: [], other: [...environments] };

	const rememberedEnvironment = remembered?.environmentId
		? byId.get(remembered.environmentId)
		: undefined;
	const latestEnvironmentId = projectId
		? null
		: latestCloudChoice(choices, "environmentId", (id) => byId.has(id));
	const environment =
		rememberedEnvironment ??
		(projectId
			? linked[0]
			: ((latestEnvironmentId ? byId.get(latestEnvironmentId) : undefined) ??
				other[0])) ??
		null;

	return { linked, other, environment };
}
