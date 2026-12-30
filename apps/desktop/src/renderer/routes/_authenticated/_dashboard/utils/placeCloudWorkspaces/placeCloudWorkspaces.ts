import { resolveProjectIconUrl } from "renderer/hooks/host-projects/resolveProjectIconUrl";
import { cloudRepoProjectId } from "renderer/lib/github/cloudRepoProjectId";

/**
 * A project standing in for a GitHub repo no host has a checkout of. Its id
 * is derived from the repo name so the ordinary placement rows (collapse,
 * hide, order) apply to it, and those rows require a uuid.
 */
interface CloudStandInProject {
	id: string;
	name: string;
	githubOwner: string | null;
	githubRepoName: string | null;
	iconUrl: string | null;
	createdAt: Date;
	updatedAt: Date;
}

/** Files each cloud workspace under the project whose GitHub repo it was created from. */
export function placeCloudWorkspaces<
	Workspace extends { id: string; createdAt: Date; updatedAt: Date },
	Project extends Pick<
		CloudStandInProject,
		"id" | "githubOwner" | "githubRepoName"
	>,
>({
	workspaces,
	projects,
	repoFullNameById,
	unknownRepoProjectName,
}: {
	workspaces: readonly Workspace[];
	projects: readonly Project[];
	/** Primary repo (`owner/name`) per cloud workspace id. */
	repoFullNameById: ReadonlyMap<string, string>;
	/** Name of the stand-in project for rows whose repo isn't known yet. */
	unknownRepoProjectName: string;
}) {
	const projectByRepo = new Map<string, Project>();
	for (const project of projects) {
		if (!project.githubOwner || !project.githubRepoName) continue;
		const key =
			`${project.githubOwner}/${project.githubRepoName}`.toLowerCase();
		if (!projectByRepo.has(key)) projectByRepo.set(key, project);
	}

	const standIns = new Map<string, CloudStandInProject>();
	const placed = workspaces.map((workspace) => {
		const repoFullName = repoFullNameById.get(workspace.id) ?? null;
		const existing =
			repoFullName && projectByRepo.get(repoFullName.toLowerCase());
		if (existing) return { workspace, project: existing, repoFullName };

		const id = cloudRepoProjectId(repoFullName);
		const standIn = standIns.get(id);
		if (standIn) {
			if (workspace.createdAt < standIn.createdAt) {
				standIn.createdAt = workspace.createdAt;
			}
			if (workspace.updatedAt > standIn.updatedAt) {
				standIn.updatedAt = workspace.updatedAt;
			}
			return { workspace, project: standIn, repoFullName };
		}
		const [githubOwner = null, githubRepoName = null] =
			repoFullName?.split("/") ?? [];
		const project: CloudStandInProject = {
			id,
			name: githubRepoName ?? unknownRepoProjectName,
			githubOwner,
			githubRepoName,
			iconUrl: resolveProjectIconUrl({ icon: null, repoOwner: githubOwner }),
			createdAt: workspace.createdAt,
			updatedAt: workspace.updatedAt,
		};
		standIns.set(id, project);
		return { workspace, project, repoFullName };
	});

	return { placed, standIns: [...standIns.values()] };
}
