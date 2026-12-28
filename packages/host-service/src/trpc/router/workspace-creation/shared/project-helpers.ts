import { TRPCError } from "@trpc/server";
import { getLocalProject } from "../../../../projects/local-project-store";
import { createGitHubRemoteResolver } from "../../../../runtime/git/resolve-github-remote";
import { createUserSimpleGit } from "../../../../runtime/git/simple-git";
import type { HostServiceContext } from "../../../../types";
import type { ProjectNotSetupCause } from "../../../error-types";
import { getGitHubRemotes } from "../../project/utils/git-remote";
import { readGitToplevel } from "../../project/utils/resolve-repo";

export function projectNotSetupError(projectId: string): TRPCError {
	return new TRPCError({
		code: "PRECONDITION_FAILED",
		message: "Project is not set up on this host",
		cause: {
			kind: "PROJECT_NOT_SETUP",
			projectId,
		} satisfies ProjectNotSetupCause,
	});
}

export interface ResolvedGithubRepo {
	owner: string;
	name: string;
	/** Canonical local clone path. */
	repoPath: string;
}

/**
 * Resolve `{owner, name, repoPath}` for a project from the **live** local
 * git remote. Cloud `repoCloneUrl` and cached `projects.repoOwner`/`repoName`
 * are setup-time snapshots that drift on rename/fork/remote re-point;
 * GitHub queries must target wherever the remote points right now.
 *
 * `rev-parse --show-toplevel` validates the path is a git repo.
 * `getGitHubRemotes` reads via `git config --get-regexp ^remote\..*\.url$`
 * to avoid `git remote -v`'s `[blob:none]` partial-clone markers.
 *
 * Remote preference: configured `remoteName` → `origin` → first GitHub remote.
 */
export async function resolveGithubRepo(
	ctx: HostServiceContext,
	projectId: string,
	options?: { originOnly?: boolean },
): Promise<ResolvedGithubRepo> {
	const local = getLocalProject(ctx.db, projectId);
	if (!local?.repoPath) {
		throw projectNotSetupError(projectId);
	}

	let gitRoot: string;
	try {
		gitRoot = await readGitToplevel(local.repoPath);
	} catch (err) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: `Failed to inspect git repository at ${local.repoPath}`,
			cause: err,
		});
	}

	const git = createUserSimpleGit(gitRoot);
	const remotes = options?.originOnly ? null : await getGitHubRemotes(git);
	const preferred = remotes
		? ((local.remoteName ? remotes.get(local.remoteName) : undefined) ??
			remotes.get("origin") ??
			remotes.values().next().value)
		: await createGitHubRemoteResolver()(
				(await git.raw(["remote", "get-url", "origin"])).trim(),
				git,
			);

	if (!preferred) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: `Repository at ${gitRoot} has no GitHub remote.`,
		});
	}

	return {
		owner: preferred.owner,
		name: preferred.name,
		repoPath: gitRoot,
	};
}
