import { useEffect, useRef } from "react";
import { useCloudWorkspaces } from "renderer/hooks/useCloudWorkspaces";
import { useArchiveWorkspaceFlow } from "renderer/lib/workspaces/useArchiveWorkspaceFlow";
import { useArchiveCloudWorkspace } from "renderer/routes/_authenticated/_dashboard/hooks/useArchiveCloudWorkspace";
import { useArchiveWorkspaceIntent } from "renderer/stores/archive-workspace-intent";

/**
 * Headless consumer of archive requests (see archive-workspace-intent): the
 * one place the archive flows are instantiated. A cloud workspace goes to the
 * cloud archive, every other one to the host archive. Both are reversible and
 * instant, so there is no dialog. Lives next to DeleteWorkspaceMount at the
 * dashboard level so it outlives every row and menu that can request it.
 */
export function ArchiveWorkspaceMount() {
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
		const batchIds = new Set(head.workspaceIds);
		const cloudIds = new Set(
			cloudWorkspaces
				.filter((row) => batchIds.has(row.id))
				.map((row) => row.id),
		);
		for (const id of cloudIds) archiveCloudWorkspace(id, batchIds);
		void archiveWorkspaces({
			workspaceIds: head.workspaceIds.filter((id) => !cloudIds.has(id)),
			batchWorkspaceIds: batchIds,
			source: head.source,
		});
	}, [head, shift, archiveWorkspaces, archiveCloudWorkspace, cloudWorkspaces]);

	return null;
}
