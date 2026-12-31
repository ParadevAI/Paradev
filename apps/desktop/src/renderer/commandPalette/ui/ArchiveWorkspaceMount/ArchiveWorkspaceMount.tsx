import { useEffect, useRef } from "react";
import { useCloudWorkspaces } from "renderer/hooks/useCloudWorkspaces";
import { authClient } from "renderer/lib/auth-client";
import { useArchiveWorkspaceFlow } from "renderer/lib/workspaces/useArchiveWorkspaceFlow";
import { useArchiveCloudWorkspace } from "renderer/routes/_authenticated/_dashboard/hooks/useArchiveCloudWorkspace";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { useArchiveWorkspaceIntent } from "renderer/stores/archive-workspace-intent";
import { useRemoveFromSidebarIntent } from "renderer/stores/remove-workspace-from-sidebar-intent";

/**
 * Headless consumer of archive requests (see archive-workspace-intent): the
 * one place the archive flows are instantiated. A cloud workspace goes to the
 * cloud archive, every other one to the host archive. Both are reversible and
 * instant, so there is no dialog. Lives next to DeleteWorkspaceMount at the
 * dashboard level so it outlives every row and menu that can request it.
 */
export function ArchiveWorkspaceMount() {
	const { data: session } = authClient.useSession();
	const userId = session?.user.id;
	const { findWorkspace } = useHostWorkspaces();
	const head = useArchiveWorkspaceIntent((s) => s.queue[0] ?? null);
	const shift = useArchiveWorkspaceIntent((s) => s.shift);
	const { archiveWorkspaces } = useArchiveWorkspaceFlow();
	const archiveCloudWorkspace = useArchiveCloudWorkspace();
	const { workspaces: cloudWorkspaces = [] } = useCloudWorkspaces();
	// The callbacks' identities follow the workspace lists; a list update
	// mid-flight must not re-run a request the effect already started.
	const startedRef = useRef<number | null>(null);

	useEffect(() => {
		if (!head || startedRef.current === head.requestId) return;
		startedRef.current = head.requestId;
		shift(head.requestId);
		if (!userId) return;
		const batchIds = new Set<string>();
		const cloudIds = new Set<string>();
		const localIds: string[] = [];
		const clouds = new Map(cloudWorkspaces.map((row) => [row.id, row]));
		for (const id of head.workspaceIds) {
			const cloud = clouds.get(id);
			const local = findWorkspace(id);
			if (
				(cloud ? cloud.createdBy?.userId : local?.createdByUserId) !== userId
			) {
				if (head.source === "hotkey" && local)
					useRemoveFromSidebarIntent.getState().request({
						workspaceId: id,
						workspaceName: local.name,
						projectId: local.projectId,
					});
				continue;
			}
			batchIds.add(id);
			if (cloud) cloudIds.add(id);
			else localIds.push(id);
		}
		for (const id of cloudIds) archiveCloudWorkspace(id, batchIds);
		if (localIds.length)
			void archiveWorkspaces({
				workspaceIds: localIds,
				batchWorkspaceIds: batchIds,
				source: head.source,
			});
	}, [
		head,
		shift,
		archiveWorkspaces,
		archiveCloudWorkspace,
		cloudWorkspaces,
		userId,
		findWorkspace,
	]);

	return null;
}
