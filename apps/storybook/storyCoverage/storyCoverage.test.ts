import { expect, test } from "bun:test";
import { appendFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { STORY_COVERAGE_BLOCKS } from "../.storybook/checks/config";
import { NO_STORY_ALLOWED } from "./allowList";

const REPO_ROOT = join(import.meta.dir, "../../..");
const CHAT_PANE =
	"apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components";
const CHAT_ROOTS = [
	`${CHAT_PANE}/ChatSession`,
	`${CHAT_PANE}/ChatPane`,
	`${CHAT_PANE}/ChatPaneTitle`,
	"apps/desktop/src/renderer/routes/_authenticated/_dashboard/chats",
	"packages/chat-ui/src",
];

function isComponentFolder(folder: string, files: string[]): boolean {
	const name = basename(folder);
	return /^[A-Z]/.test(name) && files.includes(`${name}.tsx`);
}

function componentFolders(
	folder: string,
): { path: string; hasStory: boolean }[] {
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

function report(missing: string[], staleAllowed: string[]) {
	const lines = [
		`Story coverage (report only): ${missing.length} chat component folders have no story. Set STORY_COVERAGE_BLOCKS in apps/storybook/.storybook/checks/config.ts to make this fail.`,
		...missing.map((path) => `  ${path}`),
	];
	if (staleAllowed.length > 0) {
		lines.push(
			"Allow list entries with a story or no folder:",
			...staleAllowed.map((path) => `  ${path}`),
		);
	}
	console.log(lines.join("\n"));
	const summaryFile = process.env.GITHUB_STEP_SUMMARY;
	if (!summaryFile) return;
	appendFileSync(
		summaryFile,
		[
			"## Story coverage (report only)",
			"",
			`${missing.length} chat component folders have no story.`,
			"",
			"<details><summary>Folders</summary>",
			"",
			...missing.map((path) => `- \`${path}\``),
			...staleAllowed.map((path) => `- \`${path}\` (stale allow list entry)`),
			"",
			"</details>",
			"",
		].join("\n"),
	);
}

test("every chat component folder has a story or a named blocker", () => {
	const folders = CHAT_ROOTS.flatMap((root) =>
		componentFolders(join(REPO_ROOT, root)),
	);
	const missing = folders
		.filter((folder) => !folder.hasStory && !(folder.path in NO_STORY_ALLOWED))
		.map((folder) => folder.path);
	const staleAllowed = Object.keys(NO_STORY_ALLOWED).filter(
		(path) =>
			!existsSync(join(REPO_ROOT, path)) ||
			folders.some((folder) => folder.path === path && folder.hasStory),
	);

	for (const [path, blocker] of Object.entries(NO_STORY_ALLOWED)) {
		expect(blocker.trim(), `blocker for ${path}`).not.toBe("");
	}
	if (missing.length > 0 || staleAllowed.length > 0) {
		report(missing, staleAllowed);
	}
	if (STORY_COVERAGE_BLOCKS) {
		expect(missing).toEqual([]);
		expect(staleAllowed).toEqual([]);
	}
});
