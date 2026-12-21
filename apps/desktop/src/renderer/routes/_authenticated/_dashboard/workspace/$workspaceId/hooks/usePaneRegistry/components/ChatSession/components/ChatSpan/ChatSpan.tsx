import { Trans } from "@lingui/react/macro";
import { chatImagePath } from "@superset/chat/core";
import type { RendererProps } from "@superset/chat-ui/ChatMarkdown";
import type { ComponentProps } from "react";
import { getImageMimeType } from "shared/file-types";
import { useChatPaneActions } from "../../providers/ChatPaneActionsProvider";
import { LOCAL_IMAGE_PREFIX } from "../../utils/remarkLocalPathLinks";
import { WorkspaceImage } from "./components/WorkspaceImage";

export function ChatSpan({
	node: _node,
	alt,
	title,
	...props
}: RendererProps & ComponentProps<"span"> & { alt?: string }) {
	const { workspaceId } = useChatPaneActions();
	if (!title?.startsWith(LOCAL_IMAGE_PREFIX) || typeof alt !== "string")
		return <span {...props} title={title} />;
	const source = title.slice(LOCAL_IMAGE_PREFIX.length);
	const path = chatImagePath(source);
	const mimeType = path && getImageMimeType(path);
	if (!workspaceId || !mimeType) return alt || <Trans>Image blocked</Trans>;
	return (
		<WorkspaceImage
			key={source}
			workspaceId={workspaceId}
			source={source}
			alt={alt}
			mimeType={mimeType}
		/>
	);
}
