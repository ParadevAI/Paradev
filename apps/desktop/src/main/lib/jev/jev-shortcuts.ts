import {
	layoutOf,
	mergeOf,
	popOutOf,
	run,
	unmergeOf,
	whichAgent,
} from "./jev-decide";
import {
	agentNamed,
	agentPanes,
	mainTabs,
	paneIds,
	tabCalled,
	workingTab,
} from "./jev-queries";
import type { JevCommand, JevDecision } from "./jev-types";

type Shortcut = (input: JevCommand) => JevDecision;

/** Phrases that mean one thing however they are typed, and what each does. */
const PHRASES: [phrases: string, decide: Shortcut][] = [
	["i | info | menu | help | ?", () => ({ status: "help" })],
	[
		"one more | another | another one | again | repeat",
		() => ({ status: "repeat" }),
	],
	["terminal | term | new terminal", () => run({ type: "newTerminal" })],
	["agent | agents | new agent", whichAgent],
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
		(input) => mergeOf(mainTabs(input)),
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

/** "claude chats" and "codex agent" name the agent: "claude", "codex". */
const bare = (name: string) => name.replace(/ (?:agents?|chats?)$/, "");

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
		(input) => layoutOf(input),
	],
	// "close files", "close codex", "close all agents", "close all claude chats"
	[
		/^close (all )?(?:the )?(.+?)(?: tabs?| panes?)?$/,
		(input, [, all, name = ""]) => {
			const tab = tabCalled(input, name) ?? tabCalled(input, bare(name));
			const closing = all
				? agentPanes(input, bare(name)).map((pane) => pane.id)
				: tab && paneIds(tab);
			return closing?.length
				? run({ type: "closePanes", paneIds: closing })
				: null;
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
	// "codex", "open gemini", "start a claude chat": any agent of the user's
	[
		/^(?:(?:open|new|start|run|launch) )?(?:an? )?(.+)$/,
		(input, [, name = ""]) => {
			const agent = agentNamed(input, name) ?? agentNamed(input, bare(name));
			return agent ? run({ type: "newAgent", agentId: agent.id }) : null;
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
