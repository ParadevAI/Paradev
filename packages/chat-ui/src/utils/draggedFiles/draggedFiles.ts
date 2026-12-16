const DRAGGED_FILES_MIME = "application/x-superset-dragged-files";

let dragged: (() => File[]) | null = null;

/**
 * Chromium discards a File that `dataTransfer.items.add` puts on a drag, so
 * a drag of files held in memory carries a marker and the drop reads them here.
 */
export function setDraggedFiles(
	dataTransfer: DataTransfer,
	files: () => File[],
): void {
	dataTransfer.setData(DRAGGED_FILES_MIME, "1");
	dataTransfer.effectAllowed = "copy";
	dragged = files;
}

export function clearDraggedFiles(): void {
	dragged = null;
}

export function carriesFiles(dataTransfer: DataTransfer): boolean {
	return (
		dataTransfer.types.includes("Files") ||
		dataTransfer.types.includes(DRAGGED_FILES_MIME)
	);
}

export function droppedFiles(dataTransfer: DataTransfer): File[] {
	const inMemory = dataTransfer.types.includes(DRAGGED_FILES_MIME)
		? (dragged?.() ?? [])
		: [];
	return [...inMemory, ...dataTransfer.files];
}
