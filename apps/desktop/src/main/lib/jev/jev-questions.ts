import type { JevCommand, JevTab } from "./jev-types";

const KIND_NAMES: Record<string, string> = {
	terminal: "terminal",
	browser: "web browser",
	"chat-v3": "agent chat",
	diff: "changes view",
	file: "file editor",
	files: "file tree",
};

const kindName = (kind: string) => KIND_NAMES[kind] ?? kind;

const areaName = (area: JevTab["area"]) =>
	area === "main" ? "main area" : "right sidebar";

function describeTab(tab: JevTab, position: number): string {
	const kinds = [...new Set(tab.panes.map((pane) => kindName(pane.kind)))];
	return `"${tab.title}" (${kinds.join(" and ") || "empty"}, tab ${position} of the ${areaName(tab.area)})`;
}

function positions(tabs: JevTab[]): number[] {
	const seen = { main: 0, sidebar: 0 };
	return tabs.map((tab) => {
		seen[tab.area] += 1;
		return seen[tab.area];
	});
}

export const tabQuestionId = (index: number) => `tab_${index + 1}`;

export function buildJevState(input: JevCommand) {
	const order = positions(input.tabs);
	const focusedTab = input.tabs.find((tab) => tab.id === input.focused?.tabId);
	const focusedPane = focusedTab?.panes.find(
		(pane) => pane.id === input.focused?.paneId,
	);
	return {
		command: input.command,
		focused:
			focusedTab && focusedPane
				? { tab: focusedTab.title, pane: kindName(focusedPane.kind) }
				: "nothing is focused",
		open_tabs: Object.fromEntries(
			input.tabs.map((tab, index) => [
				tabQuestionId(index),
				{
					title: tab.title,
					area: areaName(tab.area),
					position: order[index],
					panes: tab.panes.map((pane) => kindName(pane.kind)),
				},
			]),
		),
		sidebar: input.sidebarOpen ? "shown" : "hidden",
	};
}

export function buildJevQuestions(input: JevCommand) {
	const order = positions(input.tabs);
	const tabQuestions = Object.fromEntries(
		input.tabs.map((tab, index) => [
			tabQuestionId(index),
			{
				type: "noul",
				instructions: `Does \`command\` refer to the tab ${describeTab(tab, order[index] ?? index + 1)}?`,
			},
		]),
	);
	return {
		is_layout: {
			type: "noul",
			instructions:
				"Does `command` ask to change what is open in the workspace window?",
			criteria: {
				true: 'The user asks to open or close a tab, pane, terminal, browser, the changes view or the file tree, to split a pane, to switch to a tab, or to show or hide the sidebar. Terse commands count, e.g. "terminal", "close this", "changes".',
				false:
					'The user asks a question, talks about code or a problem, or asks for work to be done, e.g. "why is the build failing?" or "fix the login bug".',
			},
		},
		action: {
			type: "choice",
			instructions: "What does the user want to do in the workspace window?",
			criteria: {
				open: "Open something new: a terminal, a browser, the changes view or the file tree",
				close: "Close a tab or a pane that is open",
				focus: "Switch to a tab or pane that is already open",
				split:
					"Split the current pane to add another terminal beside or below it",
				show_sidebar: "Show the right sidebar",
				hide_sidebar: "Hide the right sidebar",
			},
		},
		open_what: {
			type: "choice",
			instructions: "What does the user want opened?",
			criteria: {
				terminal: "A new terminal tab",
				browser: "A web browser, or a web address to visit",
				changes: "The changes view: the diff of the edited files",
				files: "The file tree of the project",
			},
		},
		open_named: {
			type: "noul",
			instructions:
				"Does `command` name a kind of thing to open: a terminal, a browser or web address, the changes view, or the file tree?",
		},
		this_pane: {
			type: "noul",
			instructions:
				'Does `command` point at the pane or tab the user is in right now, with a word like "this", "current" or "here"?',
		},
		split_direction: {
			type: "choice",
			instructions: "Where should the new pane go?",
			criteria: {
				right: "Beside the current pane, to its right",
				down: "Below the current pane",
			},
		},
		...tabQuestions,
	};
}
