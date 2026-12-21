import { Trans } from "@lingui/react/macro";
import { workspaceTrpc } from "@superset/workspace-client";
import { useState } from "react";

export function WorkspaceImage({
	workspaceId,
	source,
	alt,
	mimeType,
}: {
	workspaceId: string;
	source: string;
	alt: string;
	mimeType: string;
}) {
	const image = workspaceTrpc.filesystem.readChatImage.useQuery(
		{ workspaceId, source },
		{ retry: false, refetchOnWindowFocus: false },
	);
	const [failed, setFailed] = useState(false);
	if (image.isPending) return null;
	if (!image.data || failed)
		return (
			<span className="text-muted-foreground">
				{alt || <Trans>Could not load image</Trans>}
			</span>
		);
	return (
		<img
			className="h-auto max-w-full rounded-md"
			alt={alt}
			src={`data:${mimeType};base64,${image.data}`}
			onError={() => setFailed(true)}
		/>
	);
}
