import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { HostProjectItem } from "renderer/hooks/host-projects/useHostProjects";
import {
	getHostServiceClientByUrl,
	hostServiceQueryRetry,
} from "renderer/lib/host-service-client";
import { hostQueryFn } from "renderer/lib/hostQueryFn";
import {
	PICKED_QUERY_PROPS,
	pickQueryState,
} from "renderer/lib/pickQueryState";
import {
	groupProjectTargetsByHost,
	type ProjectQueryTarget,
	useProjectQueryTargets,
} from "renderer/routes/_authenticated/_dashboard/hooks/useProjectQueryTargets";
import { getRepositoryScope } from "../../utils/getRepositoryScope";

const REPOSITORIES_KEY = ["pullRequests", "projectRepositories"] as const;

type Repository = {
	projectId: string;
	owner: string | null;
	name: string | null;
};

export async function loadRepositories(
	projectIds: string[],
	query: (input: { projectIds: string[] }) => Promise<Repository[]>,
) {
	const repositories: Repository[] = [];
	try {
		for (let i = 0; i < projectIds.length; i += 50) {
			repositories.push(
				...(await query({ projectIds: projectIds.slice(i, i + 50) })),
			);
		}
	} catch (error) {
		if (isMissingProcedureError(error)) return null;
		throw error;
	}
	return repositories;
}

export function resolvePullRequestProjects(
	projects: HostProjectItem[],
	targets: ProjectQueryTarget[],
	repositories: Repository[],
	projectFilters: string[],
	orgFilter: string | null,
) {
	const byId = new Map(repositories.map((repo) => [repo.projectId, repo]));
	const hostProjects = projects.map((project) => {
		const repo = byId.get(project.projectKey);
		return repo
			? { ...project, repoOwner: repo.owner, repoName: repo.name }
			: project;
	});
	const repoSlugByProjectId = new Map(
		hostProjects.map((project) => [
			project.projectKey,
			project.repoOwner && project.repoName
				? `${project.repoOwner}/${project.repoName}`
				: project.name,
		]),
	);
	const scope = getRepositoryScope(hostProjects, orgFilter);
	const selected = new Set(projectFilters);
	const projectTargets = targets
		.filter(
			({ projectId }) =>
				scope.projectIds.has(projectId) &&
				(!selected.size || selected.has(projectId)),
		)
		.map((target) => ({
			...target,
			repoSlug: repoSlugByProjectId.get(target.projectId),
		}));
	return {
		...scope,
		hostProjects,
		repoSlugByProjectId,
		projectTargets,
		ownersResolved: projects.every((project) => {
			const repo = byId.get(project.projectKey);
			return repo && (repo.owner || !project.repoOwner);
		}),
	};
}

export function usePullRequestProjects(
	projectFilters: string[],
	orgFilter: string | null,
) {
	const { projects, targets, isReady, canPruneFilters } =
		useProjectQueryTargets();
	const hosts = useMemo(() => groupProjectTargetsByHost(targets), [targets]);
	const queryClient = useQueryClient();
	const queries = useQueries({
		queries: hosts.map((host) => ({
			queryKey: [...REPOSITORIES_KEY, host.key, host.hostUrl],
			enabled: !!host.hostUrl,
			networkMode: "always" as const,
			gcTime: 0,
			retry: hostServiceQueryRetry,
			queryFn: hostQueryFn(host.hostUrl, async (url) => {
				const client = getHostServiceClientByUrl(url);
				return loadRepositories(
					host.projects.map((p) => p.projectId),
					(input) =>
						client.workspaceCreation.getProjectRepositories.query(input),
				);
			}),
			notifyOnChangeProps: PICKED_QUERY_PROPS,
		})),
		combine: pickQueryState,
	});
	const pending = hosts.some(
		(host, index) =>
			host.hostUrl && !queries[index]?.isSuccess && !queries[index]?.isError,
	);
	const scope = useMemo(
		() =>
			resolvePullRequestProjects(
				projects,
				targets,
				queries.flatMap((q) => q.data ?? []),
				projectFilters,
				orgFilter,
			),
		[projects, targets, queries, projectFilters, orgFilter],
	);
	const waitingForOwners = !!orgFilter && pending;

	return {
		...scope,
		projectTargets: waitingForOwners ? [] : scope.projectTargets,
		areProjectsReady: isReady && !waitingForOwners,
		canPruneFilters:
			canPruneFilters &&
			(!orgFilter ||
				(queries.every((q) => q.isSuccess) && scope.ownersResolved)),
		refreshRepositories: () =>
			queryClient.invalidateQueries({ queryKey: REPOSITORIES_KEY }),
	};
}
