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

const run = (intent: JevIntent): JevDecision => ({ status: "run", intent });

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

/** Commands typed as one exact word or phrase need no model. */
export function decideShorthand(input: JevCommand): JevDecision | null {
	const text = input.command.trim().toLowerCase().replace(/\s+/g, " ");
	switch (text) {
		case "i":
		case "info":
		case "menu":
		case "help":
		case "?":
			return { status: "help" };
		case "claude":
			return run({ type: "newAgent", agent: "claude" });
		case "terminal":
		case "term":
		case "new terminal":
			return run({ type: "newTerminal" });
		case "changes":
		case "diff":
			return run({ type: "openTool", tool: "changes" });
		case "files":
			return run({ type: "openTool", tool: "files" });
		case "browser":
			return run({ type: "openTool", tool: "browser" });
		case "split":
		case "split right":
			return run({ type: "split", direction: "right" });
		case "split down":
			return run({ type: "split", direction: "down" });
		case "sidebar":
			return run({ type: "sidebar", open: !input.sidebarOpen });
		case "close":
			return input.focused
				? run({ type: "closePanes", paneIds: [input.focused.paneId] })
				: { status: "unsure" };
		default:
			return null;
	}
}

function namedTabs(input: JevCommand, answers: JevAnswers, above: number) {
	return input.tabs.filter(
		(_, index) => (answers[tabQuestionId(index)]?.noul ?? 0) > above,
	);
}

const paneIds = (tab: JevTab) => tab.panes.map((pane) => pane.id);

function decideClose(input: JevCommand, answers: JevAnswers): JevDecision {
	const named = namedTabs(input, answers, YES);
	if (named.length > 1) {
		return { status: "ambiguous", titles: named.map((tab) => tab.title) };
	}
	const [tab] = named;
	if (tab) return run({ type: "closePanes", paneIds: paneIds(tab) });

	const nothingNamed = namedTabs(input, answers, NO).length === 0;
	const pointsHere = (answers.this_pane?.noul ?? 0) > YES;
	if (!input.focused || !(pointsHere || nothingNamed)) {
		return { status: "unsure" };
	}
	const focusedTab = input.tabs.find((tab) => tab.id === input.focused?.tabId);
	const wholeTab = words(input.command).includes("tab");
	return run({
		type: "closePanes",
		paneIds:
			wholeTab && focusedTab ? paneIds(focusedTab) : [input.focused.paneId],
	});
}

function decideFocus(input: JevCommand, answers: JevAnswers): JevDecision {
	const named = namedTabs(input, answers, YES);
	if (named.length > 1) {
		return { status: "ambiguous", titles: named.map((tab) => tab.title) };
	}
	const paneId = named[0]?.activePaneId ?? named[0]?.panes[0]?.id;
	return paneId ? run({ type: "focusPane", paneId }) : { status: "unsure" };
}

const MAX_NAME_LENGTH = 60;

/** The words of the command that Jev marked as the new tab's name. */
function givenName(input: JevCommand, answers: JevAnswers): string | undefined {
	if ((answers.gives_name?.noul ?? 0) <= YES) return undefined;
	const name = commandWords(input.command)
		.filter((_, index) => (answers[wordQuestionId(index)]?.noul ?? 0) > YES)
		.join(" ")
		.replace(/^["'“”‘’]+|["'“”‘’,.;:!?]+$/g, "")
		.slice(0, MAX_NAME_LENGTH)
		.trim();
	return name || undefined;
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
