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

export function carriesDraggedFiles(dataTransfer: DataTransfer): boolean {
	return dataTransfer.types.includes(DRAGGED_FILES_MIME);
}

/** The drop ends the drag here: `dragend` never reaches a source that unmounted. */
export function droppedFiles(dataTransfer: DataTransfer): File[] {
	const inMemory = carriesDraggedFiles(dataTransfer) ? (dragged?.() ?? []) : [];
	dragged = null;
	return [...inMemory, ...dataTransfer.files];
}
