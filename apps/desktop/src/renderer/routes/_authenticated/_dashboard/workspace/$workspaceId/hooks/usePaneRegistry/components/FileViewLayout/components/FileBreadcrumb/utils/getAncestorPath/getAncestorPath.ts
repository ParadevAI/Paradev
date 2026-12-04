import { getPathDirectory } from "shared/absolute-paths";

const UNC_SHARE_ROOT = /^[\\/]{2}[^\\/]+[\\/][^\\/]+$/;

export function getAncestorPath(path: string, levels: number): string {
	let ancestor = path;
	for (let level = 0; level < levels; level++) {
		if (UNC_SHARE_ROOT.test(ancestor)) break;
		const parent = getPathDirectory(ancestor);
		if (!parent) break;
		ancestor = parent;
	}
	// A bare "C:" is drive-relative on Windows, so list the drive root instead.
	return /^[A-Za-z]:$/.test(ancestor) ? `${ancestor}\\` : ancestor;
}
