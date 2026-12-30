/**
 * Route params for a pull request and its sheets. They carry the pull request's
 * own repository, which is not always the one of the workspace's project.
 */
export function pullRequestParams({
	workspaceId,
	pullNumber,
	owner,
	repo,
}: {
	workspaceId: string | null;
	pullNumber: number | null;
	owner?: string | null;
	repo?: string | null;
}) {
	return {
		id: workspaceId ?? "",
		pullRequestId: String(pullNumber),
		...(owner && repo ? { owner, repo } : {}),
	};
}
