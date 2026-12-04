import { type FileDiffMetadata, parseDiffFromFile } from "@pierre/diffs";

/** The partial diff types @pierre/diffs 1.6 can hydrate through `loadDiffFiles`. */
const HYDRATABLE_TYPES: ReadonlySet<FileDiffMetadata["type"]> = new Set([
	"change",
	"rename-changed",
	"rename-pure",
]);

/** A partial new-file diff can't be hydrated: starting an edit session on one
 * throws. It has to be rebuilt from the file's contents first. */
export function needsNewFileContentsToEdit(
	fileDiff: FileDiffMetadata,
): boolean {
	return fileDiff.isPartial && fileDiff.type === "new";
}

export function canPrepareDiffForEditing(fileDiff: FileDiffMetadata): boolean {
	return (
		!fileDiff.isPartial ||
		HYDRATABLE_TYPES.has(fileDiff.type) ||
		needsNewFileContentsToEdit(fileDiff)
	);
}

export function createNewFileEditDiff(
	fileDiff: FileDiffMetadata,
	contents: string,
): FileDiffMetadata {
	return parseDiffFromFile(null, {
		name: fileDiff.name,
		contents,
		lang: fileDiff.lang,
		cacheKey:
			fileDiff.cacheKey != null ? `${fileDiff.cacheKey}:complete` : undefined,
	});
}
