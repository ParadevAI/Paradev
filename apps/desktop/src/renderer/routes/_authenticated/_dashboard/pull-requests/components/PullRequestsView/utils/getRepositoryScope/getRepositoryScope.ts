import { normalizeGithubLogin } from "renderer/routes/_authenticated/_dashboard/pull-requests/utils/normalizeGithubLogins";

export function getRepositoryScope(
	projects: readonly { projectKey: string; repoOwner: string | null }[],
	orgFilter: string | null,
) {
	const owners = new Map<string, string>();
	const selected = orgFilter?.split(",") ?? [];
	const selectedKeys = new Set(selected.map((owner) => owner.toLowerCase()));
	const projectIds = new Set<string>();
	for (const project of projects) {
		const owner = normalizeGithubLogin(project.repoOwner);
		const key = owner?.toLowerCase();
		if (owner && key && !owners.has(key)) owners.set(key, owner);
		if (!orgFilter || (key && selectedKeys.has(key))) {
			projectIds.add(project.projectKey);
		}
	}
	return {
		organizations: [...owners.values()].sort((a, b) => a.localeCompare(b)),
		projectIds,
		availableOrgs:
			selected.filter((owner) => owners.has(owner.toLowerCase())).join(",") ||
			null,
	};
}
