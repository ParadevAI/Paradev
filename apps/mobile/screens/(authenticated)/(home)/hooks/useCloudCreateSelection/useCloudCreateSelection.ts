import {
	groupEnvironmentsForProject,
	startableCloudEnvironments,
} from "@superset/shared/cloud-environments";
import { useCloudEnvironments } from "@/hooks/useCloudEnvironments";
import {
	NO_PROJECT_KEY,
	useNewSessionPreferencesStore,
} from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";

/**
 * The environment the next cloud workspace of `projectId` is created in: the
 * one last picked for that project, else the first that opens on its
 * repository. Without a project, any environment can be the pick.
 */
export function useCloudCreateSelection(projectId: string | null) {
	const pickedId = useNewSessionPreferencesStore(
		(state) => state.environmentByProject[projectId ?? NO_PROJECT_KEY],
	);

	const environmentsQuery = useCloudEnvironments();
	const environments = startableCloudEnvironments(environmentsQuery.data ?? []);
	const { linked, other } = groupEnvironmentsForProject({
		environments,
		projectId: null,
		repositoryFullName: projectId,
	});
	const environment =
		environments.find((row) => row.id === pickedId) ??
		(projectId === null ? environments[0] : linked[0]) ??
		null;

	return { environmentsQuery, linked, other, environment };
}
