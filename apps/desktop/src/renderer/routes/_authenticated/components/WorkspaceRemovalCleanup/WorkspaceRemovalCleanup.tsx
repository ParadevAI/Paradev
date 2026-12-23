import { useEffect } from "react";
import { terminalRuntimeRegistry } from "renderer/lib/terminal/terminal-runtime-registry";
import { browserRuntimeRegistry } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components/BrowserPane/browserRuntimeRegistry";
import { getCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider/collections";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { cleanupRemovedWorkspace } from "./utils/cleanupRemovedWorkspace";

export function WorkspaceRemovalCleanup() {
	const { subscribeWorkspaceRemovals } = useHostWorkspaces();

	useEffect(
		() =>
			subscribeWorkspaceRemovals?.((removal) =>
				cleanupRemovedWorkspace(removal, {
					browserRegistry: browserRuntimeRegistry,
					releaseTerminal: (terminalId) =>
						terminalRuntimeRegistry.release(terminalId),
					getRow: (organizationId, workspaceId) =>
						getCollections(organizationId).workspaceLocalState.get(workspaceId),
					log: console.info,
				}),
			),
		[subscribeWorkspaceRemovals],
	);

	return null;
}
