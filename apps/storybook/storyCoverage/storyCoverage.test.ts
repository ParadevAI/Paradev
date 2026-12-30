import { expect, test } from "bun:test";
import { appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { STORY_COVERAGE_BLOCKS } from "../.storybook/checks/config";
import { MOBILE_NO_STORY_ALLOWED, NO_STORY_ALLOWED } from "./allowList";
import { componentFolders, REPO_ROOT } from "./componentFolders";

const CHAT_PANE =
	"apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components";

const AREAS: {
	name: string;
	roots: string[];
	allowed: Record<string, string>;
}[] = [
	{
		name: "chat",
		roots: [
			`${CHAT_PANE}/ChatSession`,
			`${CHAT_PANE}/ChatPane`,
			`${CHAT_PANE}/ChatPaneTitle`,
			"apps/desktop/src/renderer/routes/_authenticated/_dashboard/chats",
			"packages/chat-ui/src",
		],
		allowed: NO_STORY_ALLOWED,
	},
	{
		name: "mobile",
		roots: [
			"apps/mobile/components",
			"apps/mobile/screens",
			"apps/mobile/modules",
		],
		allowed: MOBILE_NO_STORY_ALLOWED,
	},
];

function report(area: string, missing: string[], staleAllowed: string[]) {
	const lines = [
		`Story coverage (report only): ${missing.length} ${area} component folders have no story. Set STORY_COVERAGE_BLOCKS in apps/storybook/.storybook/checks/config.ts to make this fail.`,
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
			`## Story coverage: ${area} (report only)`,
			"",
			`${missing.length} ${area} component folders have no story.`,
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

test.each(
	AREAS,
)("every $name component folder has a story or a named blocker", ({
	name,
	roots,
	allowed,
}) => {
	const folders = roots.flatMap((root) =>
		componentFolders(join(REPO_ROOT, root)),
	);
	const missing = folders
		.filter((folder) => !folder.hasStory && !(folder.path in allowed))
		.map((folder) => folder.path);
	const staleAllowed = Object.keys(allowed).filter(
		(path) =>
			!existsSync(join(REPO_ROOT, path)) ||
			folders.some((folder) => folder.path === path && folder.hasStory),
	);

	expect(folders).not.toEqual([]);
	for (const [path, blocker] of Object.entries(allowed)) {
		expect(blocker.trim(), `blocker for ${path}`).not.toBe("");
	}
	if (missing.length > 0 || staleAllowed.length > 0) {
		report(name, missing, staleAllowed);
	}
	if (STORY_COVERAGE_BLOCKS) {
		expect(missing).toEqual([]);
		expect(staleAllowed).toEqual([]);
	}
});
