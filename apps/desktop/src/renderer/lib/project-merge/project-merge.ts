import type { HostProjectRowsResult } from "renderer/hooks/host-projects/useHostProjects";
import { cloudTrpcClient } from "renderer/lib/cloud-trpc";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import type { PendingProjectMerge } from "renderer/stores/project-merge";
import { executeProjectMerge } from "./executeProjectMerge";

export async function runProjectMerge(
	pending: PendingProjectMerge,
	hostResults: HostProjectRowsResult[],
	beforeCommit: (oldIds: string[]) => void,
) {
	const oldIds = new Set(pending.oldIds);
	const verifyTargets = async () => {
		for (const hostId of pending.targetHostIds) {
			const result = hostResults.find(
				(item) =>
					item.target.machineId === hostId &&
					item.target.organizationId === pending.organizationId,
			);
			const row = result?.rows?.find(
				(project) => project.id === pending.targetId,
			);
			if (!result?.target.hostUrl || !result.reachable || !row)
				throw new Error(`Host ${hostId} is unavailable`);
			const found = await getHostServiceClientByUrl(
				result.target.hostUrl,
			).project.findByPath.query({ repoPath: row.repoPath });
			if (
				!("repoIdentity" in found) ||
				!found.repoIdentity ||
				!found.candidates.some(
					(candidate) =>
						candidate.id === pending.targetId &&
						candidate.source === "local-path",
				) ||
				found.repoIdentity !== pending.repoIdentity
			)
				throw new Error(
					`The repository on host ${hostId} could not be verified`,
				);
		}
	};
	const clientForHost = (hostId: string) => {
		const result = hostResults.find(
			(item) =>
				item.target.machineId === hostId &&
				item.target.organizationId === pending.organizationId,
		);
		if (!result?.target.hostUrl || !result.reachable)
			throw new Error(`Host ${hostId} is unavailable`);
		return getHostServiceClientByUrl(result.target.hostUrl);
	};
	const hosts = pending.hostIds.map(clientForHost);
	const targets = pending.targetHostIds.map(clientForHost);
	const readAliases = async () => {
		await verifyTargets();
		for (const host of [...hosts, ...targets]) {
			const aliases = await host.project.listAliases.query();
			for (const alias of aliases)
				if (
					(alias.projectId === pending.sourceId ||
						alias.projectId === pending.targetId) &&
					alias.oldId !== pending.targetId
				)
					oldIds.add(alias.oldId);
		}
	};
	const cloudInput = {
		organizationId: pending.organizationId,
		sourceId: pending.sourceId,
		targetId: pending.targetId,
	};
	const hostInput = {
		sourceId: pending.sourceId,
		targetId: pending.targetId,
		repoIdentity: pending.repoIdentity,
	};
	await executeProjectMerge({
		verifyTargets: readAliases,
		cloud: (dryRun) =>
			cloudTrpcClient.v2Project.mergeReferences.mutate({
				...cloudInput,
				dryRun,
			}),
		hosts: [
			...hosts.map((host) => async (dryRun: boolean) => {
				await host.project.mergeIdentity.mutate({
					...hostInput,
					oldIds: [...oldIds],
					dryRun,
				});
				if (!dryRun)
					await host.project.recordAliases.mutate({
						projectId: pending.targetId,
						oldIds: [...oldIds],
					});
			}),
			...targets.map(
				(host) => (dryRun: boolean) =>
					host.project.recordAliases.mutate({
						projectId: pending.targetId,
						oldIds: [...oldIds],
						dryRun,
					}),
			),
		],
		beforeCommit: () => beforeCommit([...oldIds]),
	});
}
