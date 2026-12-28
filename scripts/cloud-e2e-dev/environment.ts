import type { SQL } from "bun";

export async function findDevEnvironment(
	sql: SQL,
	organizationId: string,
	name: string,
) {
	const [environment] = await sql<
		{ region: string; bundle_sha: string | null }[]
	>`
		select region, (select sha from sandbox_bundles order by released_at desc limit 1) as bundle_sha
		from environments where organization_id = ${organizationId} and name = ${name}`;
	return environment;
}
