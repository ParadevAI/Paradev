import type { WorkspaceRemoval } from "renderer/hooks/host-workspaces/useHostWorkspaces/utils/workspaceRemovalTracker";
import type { BrowserRuntimeRegistryImpl } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components/BrowserPane/browserRuntimeRegistry";
import {
	extractPaneIds,
	getTerminalRuntimeId,
	type PaneLifecycleRow,
} from "renderer/routes/_authenticated/components/utils/paneLifecycleRows";

export interface WorkspaceRemovalCleanupDeps {
	browserRegistry: Pick<BrowserRuntimeRegistryImpl, "destroyWorkspace">;
	releaseTerminal: (terminalId: string) => void;
	getCollections: (organizationId: string) => {
		workspaceLocalState: {
			get: (workspaceId: string) => PaneLifecycleRow | undefined;
		};
	};
	log: (
		message: string,
		details: WorkspaceRemoval & { destroyedPanes: number },
	) => void;
}

export function cleanupRemovedWorkspace(
	{ workspaceId, organizationId, kind }: WorkspaceRemoval,
	{
		browserRegistry,
		releaseTerminal,
		getCollections,
		log,
	}: WorkspaceRemovalCleanupDeps,
): void {
	const destroyedPanes = browserRegistry.destroyWorkspace(workspaceId);
	log("[WorkspaceRemovalCleanup] workspace removal", {
		workspaceId,
		organizationId,
		kind,
		destroyedPanes,
	});
	// An archived workspace keeps its terminals: the host suspends them.
	if (kind !== "removed") return;
	const row =
		getCollections(organizationId).workspaceLocalState.get(workspaceId);
	if (!row) return;
	for (const terminalId of extractPaneIds([row], getTerminalRuntimeId)) {
		releaseTerminal(terminalId);
	}
}
