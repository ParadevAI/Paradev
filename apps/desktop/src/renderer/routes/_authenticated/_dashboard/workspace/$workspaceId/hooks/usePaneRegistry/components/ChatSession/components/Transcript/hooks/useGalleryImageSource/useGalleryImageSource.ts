import type { GalleryImage } from "../../utils/galleryImages";
import { useAttachmentSource } from "../useAttachmentSource";
import {
	type ChatImageSource,
	useChatImageSource,
} from "../useChatImageSource";
import { useHostAttachmentRead } from "./hooks/useHostAttachmentRead";

/** A gallery image's bytes, wherever it keeps them; needs the workspace host mounted. */
export function useGalleryImageSource(
	image: GalleryImage,
	{ full }: { full: boolean },
): ChatImageSource {
	const hostRead = useHostAttachmentRead();
	const fromPath = useChatImageSource("path" in image ? image : null, {
		full,
	});
	const fromPart = useAttachmentSource(
		"part" in image ? image.part : null,
		hostRead,
		{ full },
	);
	return "part" in image ? fromPart : fromPath;
}
