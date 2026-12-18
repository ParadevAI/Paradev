import { agentLabel } from "./jev-queries";
import type { JevAgent, JevCommand, JevTab } from "./jev-types";

const KIND_NAMES: Record<string, string> = {
	terminal: "terminal",
	browser: "web browser",
	"chat-v3": "agent chat",
	diff: "changes view",
	file: "file editor",
	files: "file tree",
};

type JevPane = JevTab["panes"][number];

const kindNameIn =
	(input: JevCommand) => (pane: Pick<JevPane, "kind" | "agent">) =>
		pane.agent
			? `${agentLabel(input, pane.agent)} agent chat`
			: (KIND_NAMES[pane.kind] ?? pane.kind);

/** The user's agents as the options of a pick-one question, by a readable key. */
export function agentOptions(agents: JevAgent[]): Map<string, JevAgent> {
	const options = new Map<string, JevAgent>();
	for (const agent of agents) {
		const key = agent.label.toLowerCase().replace(/[^a-z0-9]+/g, "_");
		options.set(options.has(key) ? `${key}_${options.size + 1}` : key, agent);
	}
	return options;
}

const describeAgent = ({ label, command }: JevAgent) =>
	command && command.toLowerCase() !== label.toLowerCase()
		? `${label} ("${command}")`
		: label;

/** Which of the user's agents to start; asked only when there is a choice. */
function agentQuestions(agents: JevAgent[]) {
	if (agents.length === 0) return {};
	const labels = agents.map((agent) => agent.label).join(", ");
	return {
		names_agent: {
			type: "noul",
			instructions: `Does \`command\` name one of these coding agents: ${labels}?`,
			criteria: {
				true: "The command names one of them, by its name, a short form of it or a misspelling of it.",
				false:
					'The command names no agent, e.g. "open an agent" or "new terminal", or names an agent that is not one of these.',
			},
		},
		...(agents.length > 1 && {
			which_agent: {
				type: "choice",
				instructions: "Which coding agent does the user want started?",
				criteria: Object.fromEntries(
					[...agentOptions(agents)].map(([key, agent]) => [
						key,
						describeAgent(agent),
					]),
				),
			},
		}),
	};
}

const areaName = (area: JevTab["area"]) =>
	area === "main" ? "main area" : "right sidebar";

function describeTab(tab: JevTab, input: JevCommand): string {
	const kinds = [...new Set(tab.panes.map(kindNameIn(input)))];
	return `"${tab.title}" (${kinds.join(" and ") || "empty"}, in the ${areaName(tab.area)})`;
}

function positions(tabs: JevTab[]): number[] {
	const seen = { main: 0, sidebar: 0 };
	return tabs.map((tab) => {
		seen[tab.area] += 1;
		return seen[tab.area];
	});
}

export const tabQuestionId = (index: number) => `tab_${index + 1}`;

const MAX_NAME_WORDS = 24;

export const wordQuestionId = (index: number) => `word_${index + 1}`;

export const commandWords = (command: string): string[] =>
	command.trim().split(/\s+/).filter(Boolean).slice(0, MAX_NAME_WORDS);

export function buildJevState(input: JevCommand) {
	const kindName = kindNameIn(input);
	const order = positions(input.tabs);
	const focusedTab = input.tabs.find((tab) => tab.id === input.focused?.tabId);
	const focusedPane = focusedTab?.panes.find(
		(pane) => pane.id === input.focused?.paneId,
	);
	return {
		command: input.command,
		focused:
			focusedTab && focusedPane
				? { tab: focusedTab.title, pane: kindName(focusedPane) }
				: "nothing is focused",
		open_tabs: Object.fromEntries(
			input.tabs.map((tab, index) => [
				tabQuestionId(index),
				{
					title: tab.title,
					area: areaName(tab.area),
					position: order[index],
					panes: tab.panes.map(kindName),
				},
			]),
		),
		sidebar: input.sidebarOpen ? "shown" : "hidden",
	};
}

export function buildJevQuestions(input: JevCommand) {
	const tabQuestions = Object.fromEntries(
		input.tabs.map((tab, index) => [
			tabQuestionId(index),
			{
				type: "noul",
				instructions: `Is the tab ${describeTab(tab, input)} one that \`command\` is about, by its name or by the kind of tab it is?`,
				criteria: {
					true: "The tab's title or what it holds fits what the command describes. Whether it is the first, the latest or one of several such tabs does not matter.",
					false:
						"The command is about a different tab or kind of tab, or about no open tab.",
				},
			},
		]),
	);
	const wordQuestions = Object.fromEntries(
		commandWords(input.command).map((word, index) => [
			wordQuestionId(index),
			{
				type: "noul",
				instructions: `Is "${word}" (word ${index + 1} of \`command\`) part of the new name the user gives to a tab?`,
				criteria: {
					true: "The word is part of the new name itself.",
					false:
						'The word is part of the instruction, such as "open", "rename", "terminal", "called" or "to", or it names what to open, such as an agent, or it describes which tab is meant, or the command gives no new name.',
				},
			},
		]),
	);
	return {
		is_layout: {
			type: "noul",
			instructions:
				"Is `command` an instruction about the tabs, panes or side panels of the workspace window?",
			criteria: {
				true: 'The user asks to open or start, close, rename, merge, unmerge, split, arrange or switch to a tab, pane, terminal, agent chat, browser, the changes view or the file tree, to show or hide a side panel, or to enter or leave zen mode. Terse commands count, e.g. "terminal", "close this", "changes".',
				false:
					'The user asks a question, talks about code or a problem, or asks for work to be done, e.g. "why is the build failing?" or "fix the login bug".',
			},
		},
		action: {
			type: "choice",
			instructions: "What does the user want to do in the workspace window?",
			criteria: {
				open: "Open or start something new: a terminal, a chat with a coding agent, a browser, the changes view or the file tree. Said with words like open, new, start, run, launch, another or one more",
				close: "Close one or more tabs or panes that are open",
				rename: "Give a tab that is already open a new name",
				merge:
					"Bring several open tabs together into one tab, as panes side by side. Said with words like merge, combine, join, group, tile or side by side",
				unmerge:
					"Take the panes of one tab apart, so that each pane gets its own tab. Said with words like unmerge, separate or split into tabs",
				pop_out: "Move one pane out of its tab into a tab of its own",
				layout:
					'Arrange the panes inside the current tab into rows and columns, e.g. "2 on top, 1 at the bottom", "3 columns", "2x2 grid" or "stack them"',
				focus: "Switch to a tab or pane that is already open",
				split:
					"Split the current pane to add another terminal beside or below it",
				show_sidebar: "Show the right sidebar",
				hide_sidebar: "Hide the right sidebar",
				zen_on:
					"Enter zen mode: hide the left and right panels so only the main area is left",
				zen_off: "Leave zen mode: bring the hidden side panels back",
			},
		},
		open_what: {
			type: "choice",
			instructions: "What does the user want opened?",
			criteria: {
				terminal: "A new terminal tab with an empty shell",
				agent:
					"A new agent chat: a terminal tab running an AI coding agent such as Claude, Codex or Gemini",
				browser: "A web browser, or a web address to visit",
				changes: "The changes view: the diff of the edited files",
				files: "The file tree of the project",
			},
		},
		open_named: {
			type: "noul",
			instructions:
				"Does `command` name a kind of thing to open: a terminal, a coding agent, a browser or web address, the changes view, or the file tree?",
		},
		gives_name: {
			type: "noul",
			instructions: "Does `command` say what new name a tab should get?",
			criteria: {
				true: 'The user gives a new name, e.g. "open claude called reviewer", "new terminal named api server" or "rename this tab to Orca".',
				false:
					'The command gives no new name, e.g. "new terminal", "open claude" or "close the server tab".',
			},
		},
		picks_all: {
			type: "noul",
			instructions: "Does `command` ask for all tabs of a kind at once?",
			criteria: {
				true: 'The command says all, every or each, or names the tabs in the plural, e.g. "close all workers" or "close the terminals".',
				false:
					'The command is about one tab, e.g. "close the server tab" or "close the latest chat".',
			},
		},
		every_tab: {
			type: "noul",
			instructions:
				"Does `command` ask for every open tab, whatever kind of tab it is?",
			criteria: {
				true: 'The command is about all the tabs, e.g. "merge all tabs" or "all open tabs in one".',
				false:
					'The command names particular tabs or one kind of tab, e.g. "all claude chats" or "claude 1 and claude 2".',
			},
		},
		picks_latest: {
			type: "noul",
			instructions:
				"Does `command` single out the most recently opened tab of a kind?",
			criteria: {
				true: 'The command says latest, last, newest or most recent, e.g. "close the latest chat".',
				false: "The command does not single out the most recent tab.",
			},
		},
		picks_first: {
			type: "noul",
			instructions:
				"Does `command` single out the earliest opened tab of a kind?",
			criteria: {
				true: 'The command says first, oldest or earliest, e.g. "rename the first chat".',
				false: "The command does not single out the earliest tab.",
			},
		},
		this_pane: {
			type: "noul",
			instructions:
				'Does `command` point at the pane or tab the user is in right now, with a word like "this", "current" or "here"?',
		},
		layout_shape: {
			type: "choice",
			instructions: "How should the panes of the tab be arranged?",
			criteria: {
				columns: "All panes in one row, side by side",
				stack: "All panes in one column, one above another",
				grid: "An even grid of rows and columns",
			},
		},
		split_direction: {
			type: "choice",
			instructions: "Where should the new pane go?",
			criteria: {
				right: "Beside the current pane, to its right",
				down: "Below the current pane",
			},
		},
		...agentQuestions(input.agents),
		...tabQuestions,
		...wordQuestions,
	};
}
