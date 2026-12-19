import type { LayoutShape } from "./jev-layout";
import { agentIn } from "./jev-queries";
import {
	agentOptions,
	commandWords,
	tabQuestionId,
	wordQuestionId,
} from "./jev-questions";
import type { JevAnswers, JevCommand } from "./jev-types";

/** A yes/no answer above YES is a yes, below NO a no, between them unsettled. */
export const YES = 0.7;
export const NO = 0.3;
/** A pick-one answer counts when Jev gives it at least this much. */
const MIN_CHOICE = 0.5;

const MAX_NAME_LENGTH = 60;

const ALL_WORDS = ["all", "every", "each", "both"];
const LATEST_WORDS = ["latest", "last", "newest", "recent"];
const FIRST_WORDS = ["first", "oldest", "earliest"];
const NUMBER_WORDS = ["two", "three", "four", "five", "six", "seven", "eight"];
const SHAPES: LayoutShape[] = ["columns", "stack", "grid"];

const URL_PATTERN =
	/\bhttps?:\/\/\S+|\blocalhost(?::\d+)?(?:\/\S*)?|\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:\/\S*)?/i;

function findUrl(command: string): string | undefined {
	const match = command.match(URL_PATTERN)?.[0];
	if (!match) return undefined;
	if (/^https?:\/\//i.test(match)) return match;
	return `${match.toLowerCase().startsWith("localhost") ? "http" : "https"}://${match}`;
}

/** "2 latest", "last three": the number a command gives. */
function countIn(command: string, words: string[]): number | undefined {
	const digits = command.match(/\b\d{1,2}\b/)?.[0];
	if (digits) return Number(digits);
	const word = words.find((said) => NUMBER_WORDS.includes(said));
	return word ? NUMBER_WORDS.indexOf(word) + 2 : undefined;
}

/**
 * What the command says, as named judgments: Jev's answers with the
 * thresholds applied, plus what code reads straight from the words.
 */
export function readAnswers(input: JevCommand, answers: JevAnswers) {
	const noul = (id: string) => answers[id]?.noul ?? 0;
	const yes = (id: string) => noul(id) > YES;
	const choice = (id: string) => {
		const picked = answers[id]?.choice;
		const certainty = picked ? (answers[id]?.probabilities?.[picked] ?? 0) : 0;
		return picked && certainty >= MIN_CHOICE ? picked : undefined;
	};
	const words: string[] = input.command.toLowerCase().match(/[a-z]+/g) ?? [];
	// A cue typed outright counts; Jev covers typos and other wordings.
	const cue = (said: string[], question: string) =>
		words.some((word) => said.includes(word)) || yes(question);
	const tabScore = (index: number) => noul(tabQuestionId(index));

	const newName = yes("gives_name")
		? commandWords(input.command)
				.filter((_, index) => yes(wordQuestionId(index)))
				.join(" ")
				.replace(/^["'“”‘’]+|["'“”‘’,.;:!?]+$/g, "")
				.slice(0, MAX_NAME_LENGTH)
				.trim() || undefined
		: undefined;

	const pickedAgent =
		input.agents.length === 1
			? input.agents[0]
			: agentOptions(input.agents).get(choice("which_agent") ?? "");

	const sideOf = (said: string[]) => words.some((word) => said.includes(word));

	return {
		input,
		words,

		/** is_layout: how sure Jev is that this is about tabs, panes or panels. */
		isLayout: noul("is_layout"),
		/** action: what to do, when Jev is sure enough of it. */
		action: choice("action"),

		/** tab_N: the tabs the command is about, by name or kind. */
		namedTabs: input.tabs.filter((_, index) => tabScore(index) > YES),
		/** tab_N: no tab comes even close to being named. */
		namesNoTab: !input.tabs.some((_, index) => tabScore(index) > NO),
		/** this_pane: "this", "current", "here". */
		pointsHere: yes("this_pane"),
		/** every_tab: all tabs of whatever kind. */
		everyTab: yes("every_tab"),
		wantsAll: cue(ALL_WORDS, "picks_all"),
		wantsLatest: cue(LATEST_WORDS, "picks_latest"),
		wantsFirst: cue(FIRST_WORDS, "picks_first"),
		count: countIn(input.command, words),

		/** open_named + open_what: the kind of thing to open, when one is named. */
		openWhat: noul("open_named") >= NO ? answers.open_what?.choice : undefined,
		url: findUrl(input.command),
		/**
		 * names_agent + which_agent: the agent to start. One named outright
		 * is found in code; Jev covers short forms and typos.
		 */
		agent:
			agentIn(input, words) ?? (yes("names_agent") ? pickedAgent : undefined),
		/** gives_name + word_N: the words Jev marked as the new name. */
		newName,

		/** layout_shape: columns, stack or grid, when Jev is sure enough. */
		layoutShape: SHAPES.find((shape) => shape === choice("layout_shape")),
		/** split_direction, unless the command says down or right outright. */
		splitDirection: sideOf(["down", "below", "bottom", "under"])
			? ("down" as const)
			: sideOf(["right", "beside", "side"])
				? ("right" as const)
				: answers.split_direction?.choice === "down"
					? ("down" as const)
					: ("right" as const),
	};
}

export type Said = ReturnType<typeof readAnswers>;
