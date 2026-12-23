import { Trans } from "@lingui/react/macro";
import { chatImagePath } from "@superset/chat/core";
import type { RendererProps } from "@superset/chat-ui/ChatMarkdown";
import { getImageMimeType } from "shared/file-types";
import { useChatPaneActions } from "../../providers/ChatPaneActionsProvider";
import { WorkspaceImage } from "./components/WorkspaceImage";

export function ChatImage({
	source = "",
	alt = "",
	title,
}: RendererProps & { source?: string; alt?: string; title?: string }) {
	const { workspaceId } = useChatPaneActions();
	const path = chatImagePath(source);
	const mimeType = path && getImageMimeType(path);
	if (!workspaceId || !mimeType) return alt || <Trans>Image blocked</Trans>;
	return (
		<WorkspaceImage
			key={source}
			workspaceId={workspaceId}
			source={source}
			alt={alt}
			title={title}
			mimeType={mimeType}
		/>
	);
}
