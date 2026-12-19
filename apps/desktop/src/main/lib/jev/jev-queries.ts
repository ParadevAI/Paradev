import type { JevAgent, JevCommand, JevTab } from "./jev-types";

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

const plain = (name: string) =>
	(name.toLowerCase().match(/[a-z]+/g) ?? []).join(" ");

/** What an agent can be called: its label, its built-in id, the program it starts. */
const agentNames = (agent: JevAgent) =>
	[agent.label, agent.presetId, agent.command]
		.map(plain)
		.filter((name) => name && name !== "custom");

/** The user's agent called exactly this; a label counts before an id. */
export function agentNamed(input: JevCommand, name = ""): JevAgent | undefined {
	for (const rank of [0, 1, 2]) {
		const agent = input.agents.find(
			(candidate) => agentNames(candidate)[rank] === plain(name),
		);
		if (name && agent) return agent;
	}
	return undefined;
}

/** The first agent these words name outright: "start codex called reviewer". */
export function agentIn(
	input: JevCommand,
	words: string[],
): JevAgent | undefined {
	const text = ` ${words.join(" ")} `;
	const found = input.agents.flatMap((agent) =>
		agentNames(agent).flatMap((name) => {
			const at = text.indexOf(` ${name} `);
			return at < 0 ? [] : { agent, at, length: name.length };
		}),
	);
	found.sort((a, b) => a.at - b.at || b.length - a.length);
	return found[0]?.agent;
}

/** The label of the agent running in a pane, e.g. "Antigravity" for "agy". */
export const agentLabel = (input: JevCommand, id: string) =>
	input.agents.find((agent) => agent.presetId === id)?.label ?? id;

/** The panes running the agent called this; "agents" means every agent. */
export function agentPanes(input: JevCommand, name = ""): JevPane[] {
	const running = input.tabs
		.flatMap((tab) => tab.panes)
		.filter((pane) => pane.agent);
	if (name === "agent" || name === "agents") return running;
	const id = agentNamed(input, name)?.presetId ?? name;
	return running.filter((pane) => pane.agent === id);
}

const KIND_WORDS: Record<string, string> = {
	files: "files",
	changes: "diff",
	diff: "diff",
	browser: "browser",
	pages: "pages-list",
};

/**
 * The one tab with exactly this title, or the one tab of the kind or
 * running the agent this word names.
 */
export function tabCalled(input: JevCommand, name = ""): JevTab | undefined {
	const byTitle = input.tabs.filter(
		(tab) => tab.title.trim().toLowerCase() === name,
	);
	if (byTitle.length > 0) return byTitle.length === 1 ? byTitle[0] : undefined;
	const kind = KIND_WORDS[name];
	const agent = agentNamed(input, name)?.presetId;
	const byKind = input.tabs.filter((tab) =>
		tab.panes.some((pane) =>
			kind ? pane.kind === kind : agent !== undefined && pane.agent === agent,
		),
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
