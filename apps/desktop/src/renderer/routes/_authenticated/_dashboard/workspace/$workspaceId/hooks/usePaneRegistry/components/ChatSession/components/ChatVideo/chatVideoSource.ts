import { chatWorkspacePath } from "@superset/chat/core";
import { isPreviewableVideoFile } from "shared/file-types";
import type { ChatPaneActions } from "../../providers/ChatPaneActionsProvider";
import { workspaceMediaSource } from "../../utils/workspaceSource";

const MAX_VIDEO_PATH_LENGTH = 4096;
const MAX_VIDEO_PATH_SEGMENTS = 64;

export function chatVideoSource(
	source: string,
	{ workspaceId, worktreePath: root }: ChatPaneActions,
) {
	if (!workspaceId || !root) return null;
	const path = chatWorkspacePath(workspaceMediaSource(source, root));
	if (
		!path ||
		path.length > MAX_VIDEO_PATH_LENGTH ||
		path.split("/").length > MAX_VIDEO_PATH_SEGMENTS ||
		!isPreviewableVideoFile(path)
	)
		return null;
	return { workspaceId, root, source, path };
}
