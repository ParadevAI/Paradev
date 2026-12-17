import type { WorkspaceRemoval } from "renderer/hooks/host-workspaces/useHostWorkspaces/utils/workspaceRemovalTracker";
import type { BrowserRuntimeRegistryImpl } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components/BrowserPane/browserRuntimeRegistry";
import type { PaneLifecycleRow } from "renderer/routes/_authenticated/components/utils/paneLifecycleRows";

export interface WorkspaceRemovalCleanupDeps {
	browserRegistry: Pick<BrowserRuntimeRegistryImpl, "destroyWorkspace">;
	releaseTerminal: (terminalId: string) => void;
	getRow: (workspaceId: string) => PaneLifecycleRow | undefined;
}

export function cleanupRemovedWorkspace(
	_removal: WorkspaceRemoval,
	_deps: WorkspaceRemovalCleanupDeps,
): void {}
