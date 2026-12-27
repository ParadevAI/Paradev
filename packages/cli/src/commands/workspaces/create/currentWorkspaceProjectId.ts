import { readPublicEnv } from "@superset/shared/public-env";
import type { HostServiceClient } from "../../../lib/host-target";

export async function currentWorkspaceProjectId(
	client: HostServiceClient,
): Promise<string | undefined> {
	const workspaceId = readPublicEnv("WORKSPACE_ID");
	if (!workspaceId) return undefined;
	const workspaces = await client.workspace.list.query();
	return (
		workspaces.find((workspace) => workspace.id === workspaceId)?.projectId ??
		undefined
	);
}
