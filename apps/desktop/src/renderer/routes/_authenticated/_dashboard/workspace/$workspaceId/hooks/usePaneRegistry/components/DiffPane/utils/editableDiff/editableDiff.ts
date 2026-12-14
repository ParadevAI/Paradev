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

/** Null when `contents` no longer match the patch's lines: the file changed
 * after its patch was fetched, and the `git:changed` refetch will follow. */
export function createNewFileEditDiff(
	fileDiff: FileDiffMetadata,
	contents: string,
): FileDiffMetadata | null {
	const complete = parseDiffFromFile(null, {
		name: fileDiff.name,
		contents,
		lang: fileDiff.lang,
	});
	const patchLines = fileDiff.additionLines;
	const fileLines = complete.additionLines;
	if (patchLines.length !== fileLines.length) return null;
	const matches = patchLines.every(
		(line, index) =>
			withoutNewline(line) === withoutNewline(fileLines[index] ?? ""),
	);
	return matches ? complete : null;
}

function withoutNewline(line: string): string {
	return line.endsWith("\n") ? line.slice(0, -1) : line;
}
