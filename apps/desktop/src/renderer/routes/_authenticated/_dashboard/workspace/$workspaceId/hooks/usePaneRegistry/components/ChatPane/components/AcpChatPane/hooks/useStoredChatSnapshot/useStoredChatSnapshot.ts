import type { StoredChat } from "@superset/chat/core";
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { useCloudWorkspaces } from "renderer/hooks/useCloudWorkspaces";
import { electronQueryClient } from "renderer/providers/ElectronTRPCProvider";
import { useWorkspace } from "renderer/routes/_authenticated/_dashboard/workspace/providers/WorkspaceProvider";
import {
	loadOlderStoredChat,
	loadStoredChatSnapshot,
	storedChatSnapshotKey,
} from "../../../../../../../../utils/loadStoredChatSnapshot";

/**
 * A cloud chat as the database holds it, so its pane shows the conversation
 * while the box wakes instead of an empty transcript. Null for a computer's
 * chat: the API keeps only a cloud box's.
 */
export function useStoredChatSnapshot(sessionId: string | null): {
	stored: StoredChat | null | undefined;
	loadOlder: () => Promise<boolean>;
} {
	const { workspace } = useWorkspace();
	const { workspaces: cloudWorkspaces = [] } = useCloudWorkspaces();
	const isCloud = cloudWorkspaces.some((row) => row.id === workspace.id);
	// The app's query client, not the workspace's: the next pane of this workspace reads what this one loaded.
	const query = useQuery(
		{
			queryKey: storedChatSnapshotKey(sessionId),
			queryFn: () => loadStoredChatSnapshot(sessionId as string),
			enabled: isCloud && sessionId !== null,
			staleTime: 60_000,
			// A box that syncs pushes a running chat as it goes, so its copy can be behind within the minute.
			refetchOnMount: (query) => (query.state.data ? "always" : true),
			retry: false,
		},
		electronQueryClient,
	);
	const loadOlder = useCallback(async () => {
		const key = storedChatSnapshotKey(sessionId);
		const current = electronQueryClient.getQueryData<StoredChat | null>(key);
		if (!current) return false;
		electronQueryClient.setQueryData(key, await loadOlderStoredChat(current));
		return true;
	}, [sessionId]);
	if (query.isPending && query.fetchStatus === "fetching")
		return { stored: undefined, loadOlder };
	return { stored: query.data ?? null, loadOlder };
}
