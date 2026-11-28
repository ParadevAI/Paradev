import { useLingui } from "@lingui/react/macro";
import { AttachmentFileCard } from "@superset/chat-ui/AttachmentFileCard";
import { useState } from "react";
import { ImagePreviewOverlay } from "renderer/routes/_authenticated/components/ImagePreviewOverlay";
import { useCopyImageToClipboard } from "renderer/routes/_authenticated/hooks/useCopyImageToClipboard";
import { useSaveImageToDownloads } from "renderer/routes/_authenticated/hooks/useSaveImageToDownloads";
import type { AttachmentPart } from "../../../../../../../../../../utils/sendAttachmentsToWorkspace";
import {
	type HostAttachmentRead,
	useAttachmentSource,
} from "../../../../../../hooks/useAttachmentSource";
import { ChatImageContextMenu } from "../../../../../ChatImageContextMenu";

/**
 * An image the user pasted or dropped into the composer. These arrive as
 * attachment parts (bytes behind an attachment id) rather than workspace
 * paths, so they are not part of the transcript gallery; each thumbnail opens
 * its own preview, with the same copy and download actions.
 */
export function AttachmentThumbnail({
	hostRead,
	part,
}: {
	hostRead: HostAttachmentRead | null;
	part: AttachmentPart;
}) {
	const { t } = useLingui();
	const { src, isLoading } = useAttachmentSource(part, hostRead);
	const [unrenderable, setUnrenderable] = useState(false);
	const [previewOpen, setPreviewOpen] = useState(false);
	const copyImage = useCopyImageToClipboard();
	const saveImageToDownloads = useSaveImageToDownloads();

	if (isLoading)
		return (
			<div className="size-40 animate-pulse rounded-2xl bg-foreground/10" />
		);
	if (!src || unrenderable)
		return (
			<AttachmentFileCard
				className="w-auto min-w-40 max-w-72"
				mediaType={part.mimeType}
				name={part.name}
			/>
		);
	const filename = part.name;
	const openPreview = () => setPreviewOpen(true);
	return (
		<>
			<ChatImageContextMenu
				filename={part.name}
				onPreview={openPreview}
				src={src}
			>
				<button
					type="button"
					aria-label={t({ message: `Preview ${filename}` })}
					className="block size-40 cursor-zoom-in overflow-hidden rounded-2xl"
					onClick={openPreview}
				>
					<img
						alt={part.name}
						className="size-full object-cover"
						draggable={false}
						onError={() => setUnrenderable(true)}
						src={src}
					/>
				</button>
			</ChatImageContextMenu>
			<ImagePreviewOverlay
				filename={part.name}
				onClose={() => setPreviewOpen(false)}
				onCopy={() => copyImage(src)}
				onDownload={() => saveImageToDownloads(src, part.name)}
				open={previewOpen}
				src={src}
			/>
		</>
	);
}
