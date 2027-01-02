import { useCallback } from "react";
import { useDraftKeys } from "@/screens/(authenticated)/hooks/useDraftKeys";
import { useComposerDraftsStore } from "@/screens/(authenticated)/stores/composerDraftsStore";

/** Drops the draft of a workspace whose deletion is confirmed. */
export function useClearWorkspaceDraft() {
	const draftKeys = useDraftKeys();
	return useCallback(
		(workspaceId: string) =>
			useComposerDraftsStore
				.getState()
				.clearDraft(draftKeys.workspace(workspaceId)),
		[draftKeys],
	);
}
