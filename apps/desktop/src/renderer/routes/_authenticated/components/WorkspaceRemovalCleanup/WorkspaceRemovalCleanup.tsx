import { useEffect, useRef } from "react";
import { terminalRuntimeRegistry } from "renderer/lib/terminal/terminal-runtime-registry";
import { browserRuntimeRegistry } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components/BrowserPane/browserRuntimeRegistry";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { cleanupRemovedWorkspace } from "./utils/cleanupRemovedWorkspace";

export function WorkspaceRemovalCleanup() {
	const { subscribeWorkspaceRemovals } = useHostWorkspaces();
	const collections = useCollections();
	const collectionsRef = useRef(collections);
	collectionsRef.current = collections;

	useEffect(
		() =>
			subscribeWorkspaceRemovals?.((removal) =>
				cleanupRemovedWorkspace(removal, {
					browserRegistry: browserRuntimeRegistry,
					releaseTerminal: (terminalId) =>
						terminalRuntimeRegistry.release(terminalId),
					getRow: (workspaceId) =>
						collectionsRef.current.workspaceLocalState.get(workspaceId),
					log: console.info,
				}),
			),
		[subscribeWorkspaceRemovals],
	);

	return null;
}
