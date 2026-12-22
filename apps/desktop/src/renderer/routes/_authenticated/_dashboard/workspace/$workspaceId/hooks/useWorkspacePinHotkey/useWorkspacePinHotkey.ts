import { useHotkey } from "renderer/hotkeys";
import { useDashboardSidebarState } from "renderer/routes/_authenticated/hooks/useDashboardSidebarState";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";

/** Binds "toggle pin" to the open workspace for as long as its page is mounted. */
export function useWorkspacePinHotkey(
	workspaceId: string,
	projectId: string | null,
): void {
	const collections = useCollections();
	const { setWorkspacePinned } = useDashboardSidebarState();

	useHotkey("TOGGLE_PIN_WORKSPACE", () => {
		const isPinned =
			collections.workspaceLocalState.get(workspaceId)?.sidebarState.pinnedAt !=
			null;
		setWorkspacePinned(workspaceId, projectId, !isPinned);
	});
}
