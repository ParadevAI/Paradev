import type { JevCommand, JevTab } from "./jev-types";

type JevPane = JevTab["panes"][number];

export const paneIds = (tab: JevTab) => tab.panes.map((pane) => pane.id);

export const mainTabs = (input: JevCommand) =>
	input.tabs.filter((tab) => tab.area === "main");

export const oldestFirst = (tabs: JevTab[]) =>
	[...tabs].sort((a, b) => a.createdAt - b.createdAt);

/** The tab that has keyboard focus, in the main area or the right sidebar. */
export const focusedTab = (input: JevCommand) =>
	input.tabs.find((tab) => tab.id === input.focused?.tabId);

/** The main-area tab the user is looking at. */
export function workingTab(input: JevCommand): JevTab | undefined {
	const focused = focusedTab(input);
	if (focused?.area === "main") return focused;
	return input.tabs.find((tab) => tab.id === input.activeMainTabId);
}

const KIND_WORDS: Record<string, string> = {
	files: "files",
	changes: "diff",
	diff: "diff",
	browser: "browser",
	pages: "pages-list",
};

/** The one tab with exactly this title, or the one tab of the kind this word names. */
export function tabCalled(input: JevCommand, name = ""): JevTab | undefined {
	const byTitle = input.tabs.filter(
		(tab) => tab.title.trim().toLowerCase() === name,
	);
	if (byTitle.length > 0) return byTitle.length === 1 ? byTitle[0] : undefined;
	const kind = KIND_WORDS[name];
	const byKind = input.tabs.filter((tab) =>
		tab.panes.some((pane) => pane.kind === kind),
	);
	return byKind.length === 1 ? byKind[0] : undefined;
}

/** "pop out the terminal": the one pane of the tab these words name by kind. */
export function paneOfKind(
	tab: JevTab | undefined,
	words: string[],
): JevPane | undefined {
	const named = (tab?.panes ?? []).filter(
		(pane) =>
			(pane.agent && words.includes(pane.agent)) ||
			(pane.kind === "terminal" && !pane.agent && words.includes("terminal")) ||
			(pane.kind !== "terminal" && words.includes(pane.kind)),
	);
	return named.length === 1 ? named[0] : undefined;
}
