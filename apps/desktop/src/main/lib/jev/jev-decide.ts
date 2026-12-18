import { type LayoutShape, parseLayout, shapeRows } from "./jev-layout";
import { commandWords, tabQuestionId, wordQuestionId } from "./jev-questions";
import type {
	JevAnswers,
	JevCommand,
	JevDecision,
	JevIntent,
	JevTab,
} from "./jev-types";

const YES = 0.7;
const NO = 0.3;
const MIN_ACTION = 0.5;

export const run = (intent: JevIntent): JevDecision => ({
	status: "run",
	intent,
});

const tabScore = (answers: JevAnswers, index: number) =>
	answers[tabQuestionId(index)]?.noul ?? 0;

const says = (answers: JevAnswers, id: string) =>
	(answers[id]?.noul ?? 0) > YES;

export const paneIds = (tab: JevTab) => tab.panes.map((pane) => pane.id);

const words = (command: string): string[] =>
	command.toLowerCase().match(/[a-z]+/g) ?? [];

const URL_PATTERN =
	/\bhttps?:\/\/\S+|\blocalhost(?::\d+)?(?:\/\S*)?|\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:\/\S*)?/i;

export function findUrl(command: string): string | undefined {
	const match = command.match(URL_PATTERN)?.[0];
	if (!match) return undefined;
	if (/^https?:\/\//i.test(match)) return match;
	return `${match.toLowerCase().startsWith("localhost") ? "http" : "https"}://${match}`;
}

function splitDirection(command: string, answers: JevAnswers) {
	const said = words(command);
	if (said.some((word) => ["down", "below", "bottom", "under"].includes(word)))
		return "down" as const;
	if (said.some((word) => ["right", "beside", "side"].includes(word)))
		return "right" as const;
	return answers.split_direction?.choice === "down" ? "down" : "right";
}

const MAX_NAME_LENGTH = 60;

/** The words of the command that Jev marked as the new tab's name. */
function givenName(input: JevCommand, answers: JevAnswers): string | undefined {
	if (!says(answers, "gives_name")) return undefined;
	const name = commandWords(input.command)
		.filter((_, index) => (answers[wordQuestionId(index)]?.noul ?? 0) > YES)
		.join(" ")
		.replace(/^["'“”‘’]+|["'“”‘’,.;:!?]+$/g, "")
		.slice(0, MAX_NAME_LENGTH)
		.trim();
	return name || undefined;
}

const ALL_WORDS = ["all", "every", "each", "both"];
const LATEST_WORDS = ["latest", "last", "newest", "recent"];
const FIRST_WORDS = ["first", "oldest", "earliest"];
const NUMBER_WORDS = ["two", "three", "four", "five", "six", "seven", "eight"];

/** A cue said outright counts; Jev covers typos and other wordings. */
const cued = (
	input: JevCommand,
	answers: JevAnswers,
	said: string[],
	question: string,
) =>
	words(input.command).some((word) => said.includes(word)) ||
	says(answers, question);

/** "2 latest", "last three": how many tabs a first or latest cue covers. */
function countIn(command: string): number | undefined {
	const digits = command.match(/\b\d{1,2}\b/)?.[0];
	if (digits) return Number(digits);
	const word = words(command).find((said) => NUMBER_WORDS.includes(said));
	return word ? NUMBER_WORDS.indexOf(word) + 2 : undefined;
}

const byAge = (a: JevTab, b: JevTab) => a.createdAt - b.createdAt;

/** The first or latest `count` of these tabs when the command says so. */
function byCue(
	input: JevCommand,
	answers: JevAnswers,
	tabs: JevTab[],
	count: number,
): JevTab[] | null {
	const oldestFirst = [...tabs].sort(byAge);
	if (cued(input, answers, LATEST_WORDS, "picks_latest")) {
		return oldestFirst.slice(-count);
	}
	if (cued(input, answers, FIRST_WORDS, "picks_first")) {
		return oldestFirst.slice(0, count);
	}
	return null;
}

/**
 * The tabs the command is about. Several tabs can fit one description
 * ("claude chat"), so the command has to say all, latest or first.
 */
function pickTabs(input: JevCommand, answers: JevAnswers): JevTab[] | null {
	const named = input.tabs.filter((_, index) => tabScore(answers, index) > YES);
	if (named.length <= 1) return named;
	if (cued(input, answers, ALL_WORDS, "picks_all")) return named;
	return byCue(input, answers, named, 1);
}

/** The main-area tab the user is looking at. */
export function workingTab(input: JevCommand): JevTab | undefined {
	const focused = input.tabs.find((tab) => tab.id === input.focused?.tabId);
	if (focused?.area === "main") return focused;
	return input.tabs.find((tab) => tab.id === input.activeMainTabId);
}

export function unmergeOf(tab: JevTab | undefined): JevDecision {
	if (!tab) return { status: "unsure" };
	if (tab.panes.length < 2) return { status: "single_pane" };
	return run({ type: "unmergeTab", tabId: tab.id });
}

export function popOutOf(
	tab: JevTab | undefined,
	paneId: string | undefined,
): JevDecision {
	if (!tab) return { status: "unsure" };
	if (tab.panes.length < 2) return { status: "single_pane" };
	const pane = tab.panes.find((candidate) => candidate.id === paneId);
	return pane
		? run({ type: "popOutPane", paneId: pane.id })
		: { status: "unsure" };
}

/** "pop out the terminal": the one pane of the tab the command names by kind. */
function paneSaid(tab: JevTab | undefined, command: string) {
	const said = words(command);
	const named = (tab?.panes ?? []).filter(
		(pane) =>
			(pane.agent && said.includes(pane.agent)) ||
			(pane.kind === "terminal" && !pane.agent && said.includes("terminal")) ||
			(pane.kind !== "terminal" && said.includes(pane.kind)),
	);
	return named.length === 1 ? named[0]?.id : undefined;
}

const SHAPES: LayoutShape[] = ["columns", "stack", "grid"];

/** Code reads the numbers and places; Jev's shape is the fallback. */
export function decideLayout(
	input: JevCommand,
	answers: JevAnswers | null,
): JevDecision {
	const tab = workingTab(input);
	if (!tab) return { status: "unsure" };
	const parsed = parseLayout(input.command, tab.panes);
	if (parsed) return run({ type: "layout", tabId: tab.id, rows: parsed });
	const shape = SHAPES.find((name) => name === answers?.layout_shape?.choice);
	const certainty = shape
		? (answers?.layout_shape?.probabilities?.[shape] ?? 0)
		: 0;
	if (!shape || certainty < MIN_ACTION) return { status: "unsure" };
	return run({
		type: "layout",
		tabId: tab.id,
		rows: shapeRows(shape, tab.panes),
	});
}

export function mergeOf(tabs: JevTab[]): JevDecision {
	return tabs.length < 2
		? { status: "need_two" }
		: run({ type: "mergeTabs", tabIds: tabs.map((tab) => tab.id) });
}

/** Merging takes several tabs, so more than one match is the plain case. */
function decideMerge(input: JevCommand, answers: JevAnswers): JevDecision {
	const main = input.tabs.filter((tab) => tab.area === "main");
	const named = main.filter(
		(tab) => tabScore(answers, input.tabs.indexOf(tab)) > YES,
	);
	const meant = named.length === 0 || says(answers, "every_tab") ? main : named;
	const count = countIn(input.command) ?? 2;
	const cuedTabs = byCue(input, answers, meant, count);
	const inTabOrder = (tabs: JevTab[]) =>
		main.filter((tab) => tabs.includes(tab));
	return mergeOf(inTabOrder(cuedTabs ?? meant));
}

const ambiguous = (input: JevCommand, answers: JevAnswers): JevDecision => ({
	status: "ambiguous",
	titles: input.tabs
		.filter((_, index) => tabScore(answers, index) > YES)
		.map((tab) => tab.title),
});

/** The tab the user is in, when the command points at it or names no other. */
function focusedTab(input: JevCommand, answers: JevAnswers) {
	const nothingNamed = !input.tabs.some(
		(_, index) => tabScore(answers, index) > NO,
	);
	if (!says(answers, "this_pane") && !nothingNamed) return undefined;
	return input.tabs.find((tab) => tab.id === input.focused?.tabId);
}

function decideClose(input: JevCommand, answers: JevAnswers): JevDecision {
	const picked = pickTabs(input, answers);
	if (!picked) return ambiguous(input, answers);
	if (picked.length > 0) {
		return run({ type: "closePanes", paneIds: picked.flatMap(paneIds) });
	}
	const here = focusedTab(input, answers);
	if (!input.focused || !here) return { status: "unsure" };
	const wholeTab = words(input.command).includes("tab");
	return run({
		type: "closePanes",
		paneIds: wholeTab ? paneIds(here) : [input.focused.paneId],
	});
}

function decideFocus(input: JevCommand, answers: JevAnswers): JevDecision {
	const picked = pickTabs(input, answers);
	if (!picked || picked.length > 1) return ambiguous(input, answers);
	const paneId = picked[0]?.activePaneId ?? picked[0]?.panes[0]?.id;
	return paneId ? run({ type: "focusPane", paneId }) : { status: "unsure" };
}

function decideRename(input: JevCommand, answers: JevAnswers): JevDecision {
	const picked = pickTabs(input, answers);
	if (!picked || picked.length > 1) return ambiguous(input, answers);
	const tab = picked[0] ?? focusedTab(input, answers);
	if (!tab) return { status: "unsure" };
	if (tab.area !== "main") return { status: "sidebar_tab" };
	const title = givenName(input, answers);
	if (!title) return { status: "no_name" };
	return run({ type: "renameTab", tabId: tab.id, title });
}

function decideOpen(input: JevCommand, answers: JevAnswers): JevDecision {
	if ((answers.open_named?.noul ?? 0) < NO) return { status: "unsure" };
	switch (answers.open_what?.choice) {
		case "terminal":
			return run({ type: "newTerminal", name: givenName(input, answers) });
		case "claude":
			return run({
				type: "newAgent",
				agent: "claude",
				name: givenName(input, answers),
			});
		case "browser":
			return run({
				type: "openTool",
				tool: "browser",
				url: findUrl(input.command),
			});
		case "changes":
			return run({ type: "openTool", tool: "changes" });
		case "files":
			return run({ type: "openTool", tool: "files" });
		default:
			return { status: "unsure" };
	}
}

/** Jev supplies the judgments; which action runs is decided here. */
export function decideJevCommand(
	input: JevCommand,
	answers: JevAnswers,
): JevDecision {
	const isLayout = answers.is_layout?.noul ?? 0;
	if (isLayout < NO) return { status: "not_layout" };
	if (isLayout <= YES) return { status: "unsure" };

	const action = answers.action?.choice;
	const certainty = action ? (answers.action?.probabilities?.[action] ?? 0) : 0;
	if (!action || certainty < MIN_ACTION) return { status: "unsure" };

	switch (action) {
		case "open":
			return decideOpen(input, answers);
		case "close":
			return decideClose(input, answers);
		case "focus":
			return decideFocus(input, answers);
		case "rename":
			return decideRename(input, answers);
		case "merge":
			return decideMerge(input, answers);
		case "unmerge": {
			const picked = pickTabs(input, answers);
			if (!picked || picked.length > 1) return ambiguous(input, answers);
			return unmergeOf(picked[0] ?? workingTab(input));
		}
		case "pop_out": {
			const tab = workingTab(input);
			return popOutOf(
				tab,
				paneSaid(tab, input.command) ?? input.focused?.paneId,
			);
		}
		case "layout":
			return decideLayout(input, answers);
		case "zen_on":
			return run({ type: "zen", on: true });
		case "zen_off":
			return run({ type: "zen", on: false });
		case "split":
			return run({
				type: "split",
				direction: splitDirection(input.command, answers),
			});
		case "show_sidebar":
			return run({ type: "sidebar", open: true });
		case "hide_sidebar":
			return run({ type: "sidebar", open: false });
		default:
			return { status: "unsure" };
	}
}
