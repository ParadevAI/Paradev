import { AttachmentFileCard } from "@superset/chat-ui/AttachmentFileCard";
import { useState } from "react";
import type { AttachmentPart } from "../../../../../../../../../../utils/sendAttachmentsToWorkspace";
import {
	type HostAttachmentRead,
	useAttachmentSource,
} from "../../../../../../hooks/useAttachmentSource";

/** A part's image with no gallery to open it in, where no workspace host is mounted. */
export function AttachmentThumbnail({
	hostRead,
	part,
}: {
	hostRead: HostAttachmentRead | null;
	part: AttachmentPart;
}) {
	const source = useAttachmentSource(part, hostRead, { full: false });
	const [unrenderable, setUnrenderable] = useState(false);
	if (source.status === "loading")
		return (
			<div className="size-40 animate-pulse rounded-2xl bg-foreground/10" />
		);
	if (source.status !== "ready" || unrenderable)
		return (
			<AttachmentFileCard
				className="w-auto min-w-40 max-w-72"
				mediaType={part.mimeType}
				name={part.name}
			/>
		);
	return (
		<div className="size-40 overflow-hidden rounded-2xl">
			<img
				alt={part.name}
				className="size-full object-cover"
				draggable={false}
				onError={() => setUnrenderable(true)}
				src={source.src}
			/>
		</div>
	);
}
