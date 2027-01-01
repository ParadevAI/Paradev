import { githubApp } from "../../../lib/sandbox/clone-token";

/** Rejects when a sync of this installation could not read its repositories now. */
export async function checkInstallationAccess(
	installationId: string,
): Promise<void> {
	const app = githubApp();
	const id = Number(installationId);
	const { data: installation } = await app.octokit.request(
		"GET /app/installations/{installation_id}",
		{ installation_id: id },
	);
	// Our own suspension stops tokens too, but the sync lifts that one first.
	if (installation.suspended_by?.type === "Bot") return;
	const octokit = await app.getInstallationOctokit(id);
	await octokit.request("GET /installation/repositories", { per_page: 1 });
}
