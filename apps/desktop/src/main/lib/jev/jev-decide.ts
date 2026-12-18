import { NO, readAnswers, type Said, YES } from "./jev-judgments";
import { type LayoutShape, parseLayout, shapeRows } from "./jev-layout";
import {
	focusedTab,
	mainTabs,
	oldestFirst,
	paneIds,
	paneOfKind,
	workingTab,
} from "./jev-queries";
import type {
	JevAnswers,
	JevCommand,
	JevDecision,
	JevIntent,
	JevTab,
} from "./jev-types";

/*
 * The decision tree. Jev supplies the judgments (jev-judgments.ts names
 * them); which action runs is decided here.
 *
 *   is_layout ─ no ──────▶ not a layout command
 *       │ yes
 *     action
 *       ├─ open ─────── what to open ─▶ which agent? ─▶ new name?
 *       ├─ close ────── which tabs ──▶ else the pane or tab you are in
 *       ├─ focus ────── which tab
 *       ├─ rename ───── which tab ───▶ new name
 *       ├─ merge ────── which tabs (two or more)
 *       ├─ unmerge ──── which tab ───▶ else the tab you are in
 *       ├─ pop_out ──── which pane of the tab you are in
 *       ├─ layout ───── rows read from the words ▶ else Jev's shape
 *       ├─ split ────── right or down
 *       ├─ show_sidebar / hide_sidebar
 *       └─ zen_on / zen_off
 */

type Branch = (said: Said) => JevDecision;

const unsure: JevDecision = { status: "unsure" };

export const run = (intent: JevIntent): JevDecision => ({
	status: "run",
	intent,
});

// ── Which tabs ────────────────────────────────────────────────────────────

/** The first or latest `count` of these tabs, when the command says so. */
function byAge(said: Said, tabs: JevTab[], count: number): JevTab[] | null {
	if (said.wantsLatest) return oldestFirst(tabs).slice(-count);
	if (said.wantsFirst) return oldestFirst(tabs).slice(0, count);
	return null;
}

/**
 * The tabs the command names. Several tabs can fit one description
 * ("claude chat"); then it has to say all, latest or first, or this is null.
 */
function tabsMeant(said: Said): JevTab[] | null {
	const { namedTabs } = said;
	if (namedTabs.length <= 1 || said.wantsAll) return namedTabs;
	return byAge(said, namedTabs, 1);
}

/** The tab you are in, when the command points at it or names no other. */
const tabHere = (said: Said) =>
	said.pointsHere || said.namesNoTab ? focusedTab(said.input) : undefined;

const whichOne = (said: Said): JevDecision => ({
	status: "ambiguous",
	titles: said.namedTabs.map((tab) => tab.title),
});

/** No agent of the user's was named: answer with the ones they have. */
export const whichAgent = (input: JevCommand): JevDecision => ({
	status: "which_agent",
	agents: input.agents.map((agent) => agent.label),
});

// ── Outcomes shared with the shortcuts ────────────────────────────────────

export function mergeOf(tabs: JevTab[]): JevDecision {
	return tabs.length < 2
		? { status: "need_two" }
		: run({ type: "mergeTabs", tabIds: tabs.map((tab) => tab.id) });
}

export function unmergeOf(tab: JevTab | undefined): JevDecision {
	if (!tab) return unsure;
	if (tab.panes.length < 2) return { status: "single_pane" };
	return run({ type: "unmergeTab", tabId: tab.id });
}

export function popOutOf(
	tab: JevTab | undefined,
	paneId: string | undefined,
): JevDecision {
	if (!tab) return unsure;
	if (tab.panes.length < 2) return { status: "single_pane" };
	return tab.panes.some((pane) => pane.id === paneId) && paneId
		? run({ type: "popOutPane", paneId })
		: unsure;
}

/** Code reads the numbers and places; a shape from Jev is the fallback. */
export function layoutOf(input: JevCommand, shape?: LayoutShape): JevDecision {
	const tab = workingTab(input);
	if (!tab) return unsure;
	const rows =
		parseLayout(input.command, tab.panes) ??
		(shape ? shapeRows(shape, tab.panes) : null);
	return rows ? run({ type: "layout", tabId: tab.id, rows }) : unsure;
}

// ── The branches ──────────────────────────────────────────────────────────

const OPEN: Record<string, Branch> = {
	terminal: (said) => run({ type: "newTerminal", name: said.newName }),
	agent: (said) =>
		said.agent
			? run({ type: "newAgent", agentId: said.agent.id, name: said.newName })
			: whichAgent(said.input),
	browser: (said) => run({ type: "openTool", tool: "browser", url: said.url }),
	changes: () => run({ type: "openTool", tool: "changes" }),
	files: () => run({ type: "openTool", tool: "files" }),
};

const TREE: Record<string, Branch> = {
	open: (said) => OPEN[said.openWhat ?? ""]?.(said) ?? unsure,

	close: (said) => {
		const tabs = tabsMeant(said);
		if (!tabs) return whichOne(said);
		if (tabs.length > 0) {
			return run({ type: "closePanes", paneIds: tabs.flatMap(paneIds) });
		}
		const here = tabHere(said);
		const { focused } = said.input;
		if (!here || !focused) return unsure;
		const wholeTab = said.words.includes("tab");
		return run({
			type: "closePanes",
			paneIds: wholeTab ? paneIds(here) : [focused.paneId],
		});
	},

	focus: (said) => {
		const tabs = tabsMeant(said);
		if (!tabs || tabs.length > 1) return whichOne(said);
		const paneId = tabs[0]?.activePaneId ?? tabs[0]?.panes[0]?.id;
		return paneId ? run({ type: "focusPane", paneId }) : unsure;
	},

	rename: (said) => {
		const tabs = tabsMeant(said);
		if (!tabs || tabs.length > 1) return whichOne(said);
		const tab = tabs[0] ?? tabHere(said);
		if (!tab) return unsure;
		if (tab.area !== "main") return { status: "sidebar_tab" };
		if (!said.newName) return { status: "no_name" };
		return run({ type: "renameTab", tabId: tab.id, title: said.newName });
	},

	// Merging takes several tabs, so more than one match is the plain case.
	merge: (said) => {
		const main = mainTabs(said.input);
		const named = main.filter((tab) => said.namedTabs.includes(tab));
		const meant = named.length === 0 || said.everyTab ? main : named;
		const picked = byAge(said, meant, said.count ?? 2) ?? meant;
		return mergeOf(main.filter((tab) => picked.includes(tab)));
	},

	unmerge: (said) => {
		const tabs = tabsMeant(said);
		if (!tabs || tabs.length > 1) return whichOne(said);
		return unmergeOf(tabs[0] ?? workingTab(said.input));
	},

	pop_out: (said) => {
		const tab = workingTab(said.input);
		const pane = paneOfKind(tab, said.words);
		return popOutOf(tab, pane?.id ?? said.input.focused?.paneId);
	},

	layout: (said) => layoutOf(said.input, said.layoutShape),
	split: (said) => run({ type: "split", direction: said.splitDirection }),
	show_sidebar: () => run({ type: "sidebar", open: true }),
	hide_sidebar: () => run({ type: "sidebar", open: false }),
	zen_on: () => run({ type: "zen", on: true }),
	zen_off: () => run({ type: "zen", on: false }),
};

export function decideJevCommand(
	input: JevCommand,
	answers: JevAnswers,
): JevDecision {
	const said = readAnswers(input, answers);
	if (said.isLayout < NO) return { status: "not_layout" };
	if (said.isLayout <= YES) return unsure;
	const branch = said.action ? TREE[said.action] : undefined;
	return branch ? branch(said) : unsure;
}
