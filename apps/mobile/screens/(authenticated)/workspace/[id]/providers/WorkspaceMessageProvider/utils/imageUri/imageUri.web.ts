import type { ImageUri } from "./imageUri.types";

const MIME_SUBTYPE: Record<string, string> = {
	ico: "x-icon",
	jpg: "jpeg",
	tif: "tiff",
};

export const imageUri: ImageUri = async (base64, extension) =>
	`data:image/${MIME_SUBTYPE[extension] ?? extension};base64,${base64}`;
