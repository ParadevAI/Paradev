import {
	decideLayout,
	mergeOf,
	paneIds,
	popOutOf,
	run,
	unmergeOf,
	workingTab,
} from "./jev-decide";
import type { JevCommand, JevDecision, JevTab } from "./jev-types";

type Shortcut = (input: JevCommand) => JevDecision;

/** Phrases that mean one thing however they are typed, and what each does. */
const PHRASES: [phrases: string, decide: Shortcut][] = [
	["i | info | menu | help | ?", () => ({ status: "help" })],
	[
		"one more | another | another one | again | repeat",
		() => ({ status: "repeat" }),
	],
	["terminal | term | new terminal", () => run({ type: "newTerminal" })],
	["claude", () => run({ type: "newAgent", agent: "claude" })],
	["changes | diff", () => run({ type: "openTool", tool: "changes" })],
	["files", () => run({ type: "openTool", tool: "files" })],
	["browser", () => run({ type: "openTool", tool: "browser" })],
	["split | split right", () => run({ type: "split", direction: "right" })],
	["split down", () => run({ type: "split", direction: "down" })],
	["sidebar", (input) => run({ type: "sidebar", open: !input.sidebarOpen })],
	["zen | zen mode", () => run({ type: "zen" })],
	["exit zen | zen off", () => run({ type: "zen", on: false })],
	[
		"merge all | merge tabs | merge all tabs",
		(input) => mergeOf(input.tabs.filter((tab) => tab.area === "main")),
	],
	[
		"unmerge | unmerge this | unmerge tab | unmerge this tab | split into tabs",
		(input) => unmergeOf(workingTab(input)),
	],
	[
		"pop out | pop out this | pop out this pane",
		(input) => popOutOf(workingTab(input), input.focused?.paneId),
	],
	[
		"close",
		(input) =>
			input.focused
				? run({ type: "closePanes", paneIds: [input.focused.paneId] })
				: { status: "unsure" },
	],
];

const SHORTCUTS = new Map(
	PHRASES.flatMap(([phrases, decide]) =>
		phrases.split(" | ").map((phrase) => [phrase, decide] as const),
	),
);

const KIND_WORDS: Record<string, string> = {
	files: "files",
	changes: "diff",
	diff: "diff",
	browser: "browser",
	pages: "pages-list",
};

/** The one tab with exactly this title, or the one tab of the kind this word names. */
function tabCalled(input: JevCommand, name = ""): JevTab | undefined {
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

/**
 * Phrases with a part that varies. One that finds nothing to act on answers
 * null, and the command goes to Jev.
 */
const PATTERNS: [
	pattern: RegExp,
	decide: (input: JevCommand, match: RegExpMatchArray) => JevDecision | null,
][] = [
	[
		/^(?:(?:layout|arrange)\b.*|stack(?: them)?|side by side|grid|\d\s*(?:x|by)\s*\d(?: grid)?|(?:\d|two|three|four|five|six) (?:columns|rows))$/,
		(input) => decideLayout(input, null),
	],
	[
		/^close (?:the )?(.+?)(?: tab| pane)?$/,
		(input, [, name]) => {
			const tab = tabCalled(input, name);
			return tab ? run({ type: "closePanes", paneIds: paneIds(tab) }) : null;
		},
	],
	[
		/^(?:go to|switch to|focus) (?:the )?(.+?)(?: tab| pane)?$/,
		(input, [, name]) => {
			const tab = tabCalled(input, name);
			const paneId = tab?.activePaneId ?? tab?.panes[0]?.id;
			return paneId ? run({ type: "focusPane", paneId }) : null;
		},
	],
];

/** Commands code can answer alone, with no request to Jev. */
export function decideShorthand(input: JevCommand): JevDecision | null {
	const text = input.command.trim().toLowerCase().replace(/\s+/g, " ");
	const shortcut = SHORTCUTS.get(text);
	if (shortcut) return shortcut(input);
	for (const [pattern, decide] of PATTERNS) {
		const match = text.match(pattern);
		const decision = match && decide(input, match);
		if (decision) return decision;
	}
	return null;
}
