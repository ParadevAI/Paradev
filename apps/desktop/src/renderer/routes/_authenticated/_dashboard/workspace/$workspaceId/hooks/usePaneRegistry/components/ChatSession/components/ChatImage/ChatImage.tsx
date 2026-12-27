import { Trans } from "@lingui/react/macro";
import { chatImagePath } from "@superset/chat/core";
import type { RendererProps } from "@superset/chat-ui/ChatMarkdown";
import { getImageMimeType } from "shared/file-types";
import { useIsInsideChatLink } from "../../providers/ChatLinkProvider";
import { useChatPaneActions } from "../../providers/ChatPaneActionsProvider";
import { workspaceMediaSource } from "../../utils/workspaceSource";
import { ChatVideo, chatVideoSource } from "../ChatVideo";
import { WorkspaceImage } from "./components/WorkspaceImage";

export function ChatImage({
	source = "",
	alt = "",
	title,
}: RendererProps & { source?: string; alt?: string; title?: string }) {
	const actions = useChatPaneActions();
	const { workspaceId } = actions;
	const insideLink = useIsInsideChatLink();
	const relative = workspaceMediaSource(source, actions.worktreePath);
	const path = chatImagePath(relative);
	const video = !path && !insideLink && chatVideoSource(source, actions);
	if (video)
		return (
			<ChatVideo key={`${workspaceId}:${source}`} {...video}>
				{alt || video.path}
			</ChatVideo>
		);
	const mimeType = path && getImageMimeType(path);
	if (!workspaceId || !mimeType) return alt || <Trans>Image blocked</Trans>;
	return (
		<WorkspaceImage
			key={`${workspaceId}:${relative}`}
			workspaceId={workspaceId}
			source={relative}
			alt={alt}
			title={title}
			mimeType={mimeType}
		/>
	);
}
