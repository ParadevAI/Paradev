const MIME_SUBTYPE: Record<string, string> = {
	ico: "x-icon",
	jpg: "jpeg",
	tif: "tiff",
};

export function imageDataUri(base64: string, extension: string): string {
	return `data:image/${MIME_SUBTYPE[extension] ?? extension};base64,${base64}`;
}
