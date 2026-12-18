import { env } from "../../src/env";

export const credentials = () => ({
	token: env.VERCEL_SANDBOX_TOKEN,
	teamId: env.VERCEL_SANDBOX_TEAM_ID,
	projectId: env.VERCEL_SANDBOX_PROJECT_ID,
});

async function assertProject(expected: string): Promise<string> {
	const { token, teamId, projectId } = credentials();
	const res = await fetch(
		`https://api.vercel.com/v9/projects/${expected}?teamId=${teamId}`,
		{ headers: { authorization: `Bearer ${token}` } },
	);
	const body = (await res.json()) as { id?: string; name?: string };
	if (projectId !== expected || body.id !== expected) {
		throw new Error(
			`box project is ${projectId} (${body.id}), not ${expected}`,
		);
	}
	return body.name ?? "?";
}

export async function assertTargets(
	project: string | undefined,
	database: string | undefined,
): Promise<string> {
	if (!project || !database) {
		throw new Error("--project and --database are required");
	}
	const host = new URL(process.env.DATABASE_URL ?? "").hostname;
	const endpoint = host.split(".")[0]?.replace(/-pooler$/, "");
	if (endpoint !== database) {
		throw new Error(`DATABASE_URL is endpoint ${endpoint}, not ${database}`);
	}
	return `project ${project} (${await assertProject(project)})  database ${endpoint}`;
}

/** null when the API says it is not there; any other error is thrown, not taken as gone. */
export const unlessMissing = <T>(found: Promise<T>) =>
	found.catch((error) => {
		if (error?.response?.status === 404) return null;
		throw error;
	});
