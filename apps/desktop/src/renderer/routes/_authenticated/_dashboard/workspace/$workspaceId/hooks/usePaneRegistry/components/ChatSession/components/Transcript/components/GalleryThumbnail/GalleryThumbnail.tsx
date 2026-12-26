import { AttachmentFileCard } from "@superset/chat-ui/AttachmentFileCard";
import { useCallback, useState } from "react";
import { useGalleryImageSource } from "../../hooks/useGalleryImageSource";
import { useChatImageGallery } from "../../providers/ChatImageGalleryProvider";
import type { GalleryImage } from "../../utils/galleryImages";
import { LargeImageTile } from "./components/LargeImageTile";
import { PreviewableImage } from "./components/PreviewableImage";

/** An image of the transcript that opens in the gallery; needs the workspace host mounted. */
export function GalleryThumbnail({
	fileCardClassName,
	image,
}: {
	image: GalleryImage;
	fileCardClassName?: string;
}) {
	const { open, registerThumbnail } = useChatImageGallery();
	const source = useGalleryImageSource(image, { full: false });
	const [unrenderable, setUnrenderable] = useState(false);
	const { id } = image;
	const register = useCallback(
		(element: HTMLElement | null) => {
			registerThumbnail(id, element);
			return () => registerThumbnail(id, null);
		},
		[id, registerThumbnail],
	);
	const openPreview = () => open(image);

	if (source.status === "error" || unrenderable)
		return (
			<AttachmentFileCard
				className={fileCardClassName}
				mediaType={image.mimeType}
				name={image.filename}
			/>
		);
	if (source.status === "loading")
		return (
			<div className="size-40 animate-pulse rounded-2xl bg-foreground/10" />
		);
	if (source.status === "too-large")
		return (
			<LargeImageTile
				filename={image.filename}
				onClick={openPreview}
				ref={register}
			/>
		);
	return (
		<PreviewableImage
			alt={image.alt}
			filename={image.filename}
			mimeType={image.mimeType}
			onClick={openPreview}
			onError={() => setUnrenderable(true)}
			ref={register}
			src={source.src}
		/>
	);
}
