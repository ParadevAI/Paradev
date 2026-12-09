import { db } from "@superset/db/client";
import { environmentProjects, environments } from "@superset/db/schema";
import { eq } from "drizzle-orm";

/** The environment's primary repository, and its project when it is linked to exactly one. */
export async function environmentSource(environmentId: string): Promise<{
	projectId: string | null;
	repositoryId: string | null;
}> {
	const [environment, links] = await Promise.all([
		db.query.environments.findFirst({
			where: eq(environments.id, environmentId),
			columns: { primaryRepositoryId: true },
		}),
		db
			.select({ projectId: environmentProjects.projectId })
			.from(environmentProjects)
			.where(eq(environmentProjects.environmentId, environmentId))
			.limit(2),
	]);
	return {
		projectId: links.length === 1 ? (links[0]?.projectId ?? null) : null,
		repositoryId: environment?.primaryRepositoryId ?? null,
	};
}
