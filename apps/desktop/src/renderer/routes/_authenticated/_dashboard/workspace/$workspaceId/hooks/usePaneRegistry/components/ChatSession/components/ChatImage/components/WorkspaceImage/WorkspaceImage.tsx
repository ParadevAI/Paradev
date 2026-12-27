import { Trans } from "@lingui/react/macro";
import { workspaceTrpc } from "@superset/workspace-client";
import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { useIsInsideChatLink } from "../../../../providers/ChatLinkProvider";
import { useChatPaneActions } from "../../../../providers/ChatPaneActionsProvider";
import { workspaceFileReference } from "../../../../utils/workspaceSource";

export function WorkspaceImage({
	workspaceId,
	source,
	alt,
	title,
	mimeType,
}: {
	workspaceId: string;
	source: string;
	alt: string;
	title: string | undefined;
	mimeType: string;
}) {
	const { openLink } = useChatPaneActions();
	const insideLink = useIsInsideChatLink();
	const image = workspaceTrpc.filesystem.readChatImage.useQuery(
		{ workspaceId, source },
		{ retry: false, refetchOnWindowFocus: false },
	);
	const [failed, setFailed] = useState(false);
	if (image.isPending) return null;
	if (!image.data || failed)
		return (
			<span className="inline-flex max-w-full flex-wrap items-center gap-x-2 text-muted-foreground">
				{alt || <Trans>Could not load image</Trans>}
				{openLink && !insideLink && (
					<button
						type="button"
						title={source}
						className="inline-flex items-center gap-1 text-link hover:underline"
						onClick={(event) =>
							openLink(workspaceFileReference(source), event, "pane")
						}
					>
						<Trans>Open in tab</Trans>
						<ArrowUpRight className="size-3.5" />
					</button>
				)}
			</span>
		);
	return (
		<img
			className="h-auto max-w-full rounded-md"
			alt={alt}
			title={title}
			src={`data:${mimeType};base64,${image.data}`}
			onError={() => setFailed(true)}
		/>
	);
}
