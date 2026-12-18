import { AttachmentFileCard } from "@superset/chat-ui/AttachmentFileCard";
import { useChatPaneActions } from "../../../../providers/ChatPaneActionsProvider";
import { galleryImageId } from "../../utils/galleryImages";
import { GalleryThumbnail } from "../GalleryThumbnail";

export function AttachmentImage({
	alt,
	name,
	owner,
	path,
	type,
}: {
	/** Transcript key of the item showing the image; pairs with `path` in the gallery. */
	owner: string;
	path: string;
	type: string;
	alt?: string | undefined;
	name?: string | undefined;
}) {
	const { workspaceId } = useChatPaneActions();
	const filename = name || (path.split("/").pop() ?? path);
	if (!workspaceId)
		return <AttachmentFileCard name={filename} mediaType={type} />;
	return (
		<GalleryThumbnail
			image={{
				id: galleryImageId(owner, path),
				path,
				mimeType: type,
				filename,
				alt,
			}}
		/>
	);
}
