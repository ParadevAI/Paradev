import { useLingui } from "@lingui/react/macro";
import {
	clearDraggedFiles,
	setDraggedFiles,
} from "@superset/chat-ui/utils/draggedFiles";
import type { Ref } from "react";
import { dataUrlFile } from "./utils/dataUrlFile";

export function PreviewableImage({
	alt,
	src,
	filename,
	mimeType,
	onClick,
	onError,
	ref,
}: {
	/** A base64 data URL of the whole image. */
	src: string;
	filename: string;
	mimeType: string;
	alt?: string | undefined;
	onClick: () => void;
	onError: () => void;
	ref?: Ref<HTMLButtonElement>;
}) {
	const { t } = useLingui();
	return (
		<button
			type="button"
			aria-label={t({ message: `Preview ${filename}` })}
			className="block size-40 cursor-zoom-in overflow-hidden rounded-2xl"
			draggable
			onClick={onClick}
			onDragEnd={clearDraggedFiles}
			onDragStart={(event) => {
				// react-dnd cancels a drag that carries no native type; empty
				// text gives a terminal or an input nothing to insert.
				event.dataTransfer.setData("text/plain", "");
				setDraggedFiles(event.dataTransfer, () => [
					dataUrlFile(src, filename, mimeType),
				]);
			}}
			ref={ref}
		>
			<img
				alt={alt ?? filename}
				className="size-full object-cover"
				draggable={false}
				onError={onError}
				src={src}
			/>
		</button>
	);
}
