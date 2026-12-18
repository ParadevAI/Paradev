import { repositoryIdentity } from "@superset/shared/repository-identity";
import { useCallback } from "react";
import { useKnownHosts } from "renderer/hooks/known-hosts/useKnownHosts";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { useProjectLinkChoice } from "renderer/stores/project-link-choice";
import { useHostProjects } from "../useHostProjects";

export function useChooseProject() {
	const { projects, hostResults, isReady } = useHostProjects();
	const { hosts } = useKnownHosts();
	const { machineId } = useLocalHostService();
	const request = useProjectLinkChoice((state) => state.request);
	return useCallback(
		async (identity: string | null, projectName: string) => {
			let incomplete =
				!isReady ||
				hostResults.some(
					(result) => !result.target.hostUrl || !result.reachable,
				);
			const found = identity
				? await Promise.all(
						hostResults.map(async (result) => {
							if (!result.target.hostUrl || !result.reachable) return [];
							try {
								const rows = await getHostServiceClientByUrl(
									result.target.hostUrl,
								).project.repositoryIdentities.query();
								if (rows.some((row) => !row.available)) incomplete = true;
								return rows;
							} catch {
								incomplete = true;
								return [];
							}
						}),
					)
				: [];
			const matchingIds = new Set(
				found
					.flat()
					.filter((row) => identity && row.identity === identity)
					.map((row) => row.id),
			);
			const showAll = !identity || (incomplete && matchingIds.size === 0);
			const candidates = projects
				.flatMap((project) => {
					if (
						!showAll &&
						identity &&
						!matchingIds.has(project.id) &&
						!(
							incomplete &&
							project.repoUrl &&
							repositoryIdentity(project.repoUrl) === identity
						)
					)
						return [];
					return [
						{
							id: project.id,
							name: project.name,
							repoUrl: project.repoUrl,
							isLocal: project.hostIds.includes(machineId ?? ""),
							hostNames: project.hostIds.map(
								(id) => hosts.find((host) => host.machineId === id)?.name ?? id,
							),
						},
					];
				})
				.sort(
					(a, b) =>
						Number(b.name.toLowerCase() === projectName.toLowerCase()) -
						Number(a.name.toLowerCase() === projectName.toLowerCase()),
				);
			if (!candidates.length && !incomplete) return "create" as const;
			const choice = await request(candidates, incomplete);
			return choice === "create"
				? choice
				: (candidates.find((project) => project.id === choice) ?? null);
		},
		[hostResults, hosts, isReady, machineId, projects, request],
	);
}
