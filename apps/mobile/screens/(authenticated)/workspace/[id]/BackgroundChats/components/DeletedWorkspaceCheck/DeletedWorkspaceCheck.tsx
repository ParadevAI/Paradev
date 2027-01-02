import { useEffect } from "react";
import { usePendingPromptsStore } from "../../../stores/pendingPromptsStore";
import { useWorkspaceDeleted } from "./hooks/useWorkspaceDeleted";

/** Drops the prompts that wait for a chat with no screen when a host deleted the chat's workspace: nothing can send them. */
export function DeletedWorkspaceCheck({
	sessionId,
	workspaceId,
}: {
	sessionId: string;
	workspaceId: string;
}) {
	const deleted = useWorkspaceDeleted(workspaceId);
	useEffect(() => {
		if (deleted) usePendingPromptsStore.getState().clear(sessionId);
	}, [deleted, sessionId]);
	return null;
}
