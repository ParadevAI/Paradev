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
	getRow: (workspaceId: string) => PaneLifecycleRow | undefined;
}

export function cleanupRemovedWorkspace(
	{ workspaceId, kind }: WorkspaceRemoval,
	{ browserRegistry, releaseTerminal, getRow }: WorkspaceRemovalCleanupDeps,
): void {
	browserRegistry.destroyWorkspace(workspaceId);
	// An archived workspace keeps its terminals: the host suspends them.
	if (kind !== "removed") return;
	const row = getRow(workspaceId);
	if (!row) return;
	for (const terminalId of extractPaneIds([row], getTerminalRuntimeId)) {
		releaseTerminal(terminalId);
	}
}
