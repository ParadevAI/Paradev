import { AttachmentFileCard } from "@superset/chat-ui/AttachmentFileCard";
import { useCallback, useState } from "react";
import { useChatImageSource } from "../../../../hooks/useChatImageSource";
import { useChatImageGallery } from "../../../../providers/ChatImageGalleryProvider";
import { galleryImageId } from "../../../../utils/galleryImages";
import { ChatImageContextMenu } from "../../../ChatImageContextMenu";
import { LargeImageTile } from "../LargeImageTile";
import { PreviewableImage } from "../PreviewableImage";

export function HostAttachmentImage({
	alt,
	name: attachedName,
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
	const { open, registerThumbnail } = useChatImageGallery();
	const id = galleryImageId(owner, path);
	const name = attachedName || (path.split("/").pop() ?? path);
	const source = useChatImageSource({ path, mimeType: type }, { full: false });
	const [unrenderable, setUnrenderable] = useState(false);
	const register = useCallback(
		(element: HTMLElement | null) => {
			registerThumbnail(id, element);
			return () => registerThumbnail(id, null);
		},
		[id, registerThumbnail],
	);
	const openPreview = () => open(id);

	if (source.status === "error" || unrenderable)
		return <AttachmentFileCard name={name} mediaType={type} />;
	if (source.status === "loading")
		return (
			<div className="size-40 animate-pulse rounded-2xl bg-foreground/10" />
		);
	if (source.status === "too-large")
		return (
			<ChatImageContextMenu filename={name} onPreview={openPreview} src={null}>
				<LargeImageTile filename={name} onClick={openPreview} ref={register} />
			</ChatImageContextMenu>
		);
	return (
		<ChatImageContextMenu
			filename={name}
			onPreview={openPreview}
			src={source.src}
		>
			<PreviewableImage
				alt={alt}
				filename={name}
				onClick={openPreview}
				onError={() => setUnrenderable(true)}
				ref={register}
				src={source.src}
			/>
		</ChatImageContextMenu>
	);
}
