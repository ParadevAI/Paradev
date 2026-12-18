import { useQueries } from "@tanstack/react-query";
import { useEffect } from "react";
import { useHostProjects } from "renderer/hooks/host-projects/useHostProjects";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import {
	reconcileProjectAliases,
	resolveProjectAliases,
} from "./reconcileProjectAliases";

export function ProjectAliasReconciler() {
	const collections = useCollections();
	const { hostResults, isReady } = useHostProjects();
	const queries = useQueries({
		queries: hostResults.map((host) => ({
			queryKey: [
				"project-aliases",
				host.target.organizationId,
				host.target.machineId,
				host.rows?.map((row) => [row.id, row.updatedAt]),
			],
			enabled: Boolean(host.target.hostUrl && host.reachable),
			queryFn: () =>
				getHostServiceClientByUrl(
					host.target.hostUrl as string,
				).project.listAliases.query(),
			retry: false,
		})),
	});
	useEffect(() => {
		if (
			!isReady ||
			!hostResults.length ||
			hostResults.some((host, i) => !host.reachable || !queries[i]?.isSuccess)
		)
			return;
		const existingIds = new Set(
			hostResults.flatMap((host) => host.rows?.map((row) => row.id) ?? []),
		);
		const aliases = resolveProjectAliases(
			queries.flatMap((query) => query.data ?? []),
			existingIds,
		);
		if (!aliases.size) return;
		let cancelled = false;
		void Promise.all(
			[
				collections.sidebarProjects,
				collections.sidebarSections,
				collections.workspaceLocalState,
				collections.terminalPresets,
				collections.userPreferences,
				collections.failedWorkspaceCreates,
			].map((collection) => collection.preload()),
		)
			.then(() => {
				if (!cancelled) reconcileProjectAliases(collections, aliases);
			})
			.catch((error) =>
				console.error(
					"[project-aliases] Could not reconcile local settings",
					error,
				),
			);
		return () => {
			cancelled = true;
		};
	}, [collections, hostResults, isReady, queries]);
	return null;
}
