import { getPathDirectory } from "shared/absolute-paths";

export function getAncestorPath(path: string, levels: number): string {
	let ancestor = path;
	for (let level = 0; level < levels; level++) {
		ancestor = getPathDirectory(ancestor);
	}
	return ancestor;
}
