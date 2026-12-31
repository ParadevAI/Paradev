import { useLingui } from "@lingui/react/macro";
import { startableCloudEnvironments } from "@superset/shared/cloud-environments";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useCloudEnvironments } from "@/hooks/useCloudEnvironments";
import {
	hostProjectsQueryOptions,
	toHostProjectItem,
} from "@/hooks/useHostProjects";
import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";
import { useIsScreenVisible } from "@/hooks/useIsScreenVisible";
import { useOrgHosts } from "@/hooks/useOrgHosts";
import { hostServiceUrl } from "@/lib/host-service/client";
import { type QueryAnswer, queryAnswer } from "@/lib/query";
import { useScopeSelection } from "@/screens/(authenticated)/(home)/hooks/useScopeSelection";
import {
	NO_PROJECT_KEY,
	useNewSessionPreferencesStore,
} from "../../stores/newSessionPreferencesStore";
import { cloudProjects } from "./utils/cloudProjects";
import { pickDefaultPlace } from "./utils/pickDefaultPlace";
import { pickDefaultTarget } from "./utils/pickDefaultTarget";
import { targetsAnswer } from "./utils/targetsAnswer";

/** Sentinel host id for "create this in a cloud sandbox" (desktop's CLOUD_HOST_ID). */
export const CLOUD_TARGET_ID = "cloud";

const NO_HOST = { organizationId: "", machineId: "", isOnline: false };

export interface NewChatPlace {
	/** A machine id, or `CLOUD_TARGET_ID`. */
	id: string;
	kind: "host" | "cloud";
	name: string;
	isOnline: boolean;
	/** Empty for Cloud: there is nothing to address until create. */
	hostUrl: string;
}

export interface NewChatTarget {
	key: string;
	kind: "host" | "cloud";
	/** A machine's project id, or on Cloud the repository's full name. */
	projectId: string | null;
	projectName: string;
	projectIconUrl: string | null;
	machineId: string;
	hostName: string;
	hostUrl: string;
}

/**
 * Where a new session runs and on what: the place the user picked, and that
 * place's projects. Only the picked place is asked for its projects.
 * A sheet passes the composer's place as `shownPlaceId`: it has no
 * workspaces to work out the same default from.
 */
export function useNewChatTargets(
	workspaces: HostWorkspaceItem[] = [],
	shownPlaceId: string | null = null,
): {
	places: NewChatPlace[];
	place: NewChatPlace | null;
	targets: NewChatTarget[];
	selectedTarget: NewChatTarget | null;
	/** The place or its projects have not answered yet. */
	isResolving: boolean;
	/** Whether the machines, and the place's projects, could be read. */
	placesAnswer: QueryAnswer;
	targetsAnswer: QueryAnswer;
	targetsError: Error | null;
	retryPlaces: () => void;
	retryTargets: () => Promise<unknown>;
} {
	const { t } = useLingui();
	const { hosts, query: hostsQuery, presenceStatus } = useOrgHosts();
	const presencePending = presenceStatus === "pending";
	const scope = useScopeSelection();
	const savedPlaceId = useNewSessionPreferencesStore((state) => state.placeId);
	const placeId = shownPlaceId ?? savedPlaceId;
	const projectByPlace = useNewSessionPreferencesStore(
		(state) => state.projectByPlace,
	);
	const hydrated = useNewSessionPreferencesStore((state) => state.hasHydrated);

	const places = useMemo<NewChatPlace[]>(
		() => [
			{
				id: CLOUD_TARGET_ID,
				kind: "cloud",
				name: t({ message: "Cloud" }),
				isOnline: true,
				hostUrl: "",
			},
			...[...hosts]
				.sort((a, b) => a.name.localeCompare(b.name))
				.map((host) => ({
					id: host.machineId,
					kind: "host" as const,
					name: host.name,
					isOnline: host.isOnline,
					hostUrl: hostServiceUrl(host.organizationId, host.machineId),
				})),
		],
		[hosts, t],
	);

	const recent = useMemo(
		() =>
			workspaces.map((workspace) => ({
				placeId: "cloud" in workspace ? CLOUD_TARGET_ID : workspace.hostId,
				projectId: workspace.projectId,
				updatedAt: workspace.updatedAt,
			})),
		[workspaces],
	);

	const placesKnown = hydrated && !hostsQuery.isPending;
	const place = useMemo(() => {
		if (!placesKnown) return null;
		const picked = places.find((candidate) => candidate.id === placeId);
		if (picked) return picked;
		if (presencePending) return null;
		return pickDefaultPlace({
			places,
			inScope: new Set([
				...scope.selection.hosts,
				...(scope.cloud ? [CLOUD_TARGET_ID] : []),
			]),
			workspaces: recent,
		});
	}, [
		placesKnown,
		presencePending,
		places,
		placeId,
		scope.selection.hosts,
		scope.cloud,
		recent,
	]);

	const host =
		place?.kind === "host"
			? (hosts.find((candidate) => candidate.machineId === place.id) ?? null)
			: null;
	const polling = useIsScreenVisible();
	const projectsQuery = useQuery(
		hostProjectsQueryOptions(host ?? NO_HOST, polling),
	);
	const environmentsQuery = useCloudEnvironments();

	const targets = useMemo<NewChatTarget[]>(() => {
		if (!place) return [];
		const target = (
			projectId: string | null,
			projectName: string,
			projectIconUrl: string | null,
		): NewChatTarget => ({
			key: `${projectId ?? NO_PROJECT_KEY}:${place.id}`,
			kind: place.kind,
			projectId,
			projectName,
			projectIconUrl,
			machineId: place.id,
			hostName: place.name,
			hostUrl: place.hostUrl,
		});
		const noProject = target(null, t({ message: "No project" }), null);
		if (place.kind === "cloud") {
			return [
				noProject,
				...cloudProjects(
					startableCloudEnvironments(environmentsQuery.data ?? []),
				).map((project) => target(project.id, project.name, project.iconUrl)),
			];
		}
		if (!place.isOnline || !projectsQuery.data) return [];
		return [
			noProject,
			...projectsQuery.data
				.map(toHostProjectItem)
				.sort((a, b) => a.name.localeCompare(b.name))
				.map((project) => target(project.id, project.name, project.iconUrl)),
		];
	}, [place, environmentsQuery.data, projectsQuery.data, t]);

	const selectedTarget = useMemo(() => {
		if (!place) return null;
		const picked = projectByPlace[place.id];
		return (
			targets.find(
				(target) => (target.projectId ?? NO_PROJECT_KEY) === picked,
			) ?? pickDefaultTarget({ targets, workspaces: recent })
		);
	}, [place, projectByPlace, targets, recent]);

	const listQuery = place?.kind === "cloud" ? environmentsQuery : projectsQuery;
	const answer = targetsAnswer({
		placesKnown,
		presencePending,
		place,
		list: listQuery,
	});

	return {
		places,
		place,
		targets,
		selectedTarget,
		isResolving: answer === "loading",
		placesAnswer: queryAnswer([hostsQuery]),
		targetsAnswer: answer,
		targetsError: listQuery.error,
		retryPlaces: () => void hostsQuery.refetch(),
		retryTargets: () => listQuery.refetch(),
	};
}
