import { useCloudWorkspaces } from "renderer/hooks/useCloudWorkspaces";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

export interface WorkspaceEnvironment {
	id: string;
	name: string;
	sourceKind: string;
	scope: string;
	createdByUserId: string | null;
}

/** The cloud workspace's environment, when this user can open it: a teammate's personal environment is not listed. */
export function useWorkspaceEnvironment(
	workspaceId: string,
): WorkspaceEnvironment | null {
	return useWorkspaceEnvironmentDetails(workspaceId).environment;
}

export function useWorkspaceEnvironmentDetails(workspaceId: string) {
	const { workspaces, organizationId } = useCloudWorkspaces();
	const workspace = workspaces?.find((row) => row.id === workspaceId);
	const environmentId = workspace?.environmentId;
	const environments = cloudTrpc.environment.list.useQuery(
		{ organizationId: organizationId ?? "" },
		{ enabled: !!environmentId && !!organizationId },
	);
	const environment = environments.data?.find(
		(row) => row.id === environmentId,
	);
	return {
		workspace,
		config: environment?.config,
		policyAvailable: !environmentId || (!!environment && !environments.isError),
		environment: environment
			? {
					id: environment.id,
					name: environment.name,
					sourceKind: environment.sourceKind,
					scope: environment.scope,
					createdByUserId: environment.createdByUserId,
				}
			: null,
	};
}
