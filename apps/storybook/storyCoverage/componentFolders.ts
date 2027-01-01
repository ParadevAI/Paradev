import { readdirSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";

export const REPO_ROOT = join(import.meta.dir, "../../..");

export interface ComponentFolder {
	path: string;
	hasStory: boolean;
}

function isComponentFolder(folder: string, files: string[]): boolean {
	const name = basename(folder);
	return /^[A-Z]/.test(name) && files.includes(`${name}.tsx`);
}

export function componentFolders(folder: string): ComponentFolder[] {
	const entries = readdirSync(folder);
	const found = isComponentFolder(folder, entries)
		? [
				{
					path: relative(REPO_ROOT, folder),
					hasStory: entries.some((entry) => entry.endsWith(".stories.tsx")),
				},
			]
		: [];
	for (const entry of entries) {
		const child = join(folder, entry);
		if (entry === "providers" || entry === "node_modules") continue;
		if (statSync(child).isDirectory()) found.push(...componentFolders(child));
	}
	return found;
}
