import { chatWorkspacePath } from "@superset/chat/core";
import { isPreviewableVideoFile } from "shared/file-types";
import type { ChatPaneActions } from "../../providers/ChatPaneActionsProvider";
import { workspaceMediaSource } from "../../utils/workspaceSource";

export function chatVideoSource(
	source: string,
	{ workspaceId, worktreePath: root }: ChatPaneActions,
) {
	if (!workspaceId || !root) return null;
	const path = chatWorkspacePath(workspaceMediaSource(source, root));
	if (!path || !isPreviewableVideoFile(path)) return null;
	return { workspaceId, root, source, path };
}
