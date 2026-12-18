import type { AttachmentPart } from "../../../../../../../../utils/sendAttachmentsToWorkspace";
import { useChatPaneActions } from "../../../../../../providers/ChatPaneActionsProvider";
import { partGalleryImage } from "../../../../utils/galleryImages";
import { GalleryThumbnail } from "../../../GalleryThumbnail";
import { AttachmentThumbnail } from "./components/AttachmentThumbnail";

export function AttachmentPartImage({
	owner,
	part,
}: {
	/** Transcript key of the message showing the part; pairs with it in the gallery. */
	owner: string;
	part: AttachmentPart;
}) {
	const { workspaceId } = useChatPaneActions();
	const image = partGalleryImage(owner, part);
	if (!workspaceId || !image)
		return <AttachmentThumbnail hostRead={null} part={part} />;
	return (
		<GalleryThumbnail
			fileCardClassName="w-auto min-w-40 max-w-72"
			image={image}
		/>
	);
}
