import type { RolloverLimits, RolloverReason } from "../../rollover/index.ts";
import type { StepState } from "../../runTurnStep/index.ts";

/** A file in the Dev's folder (`/agent`), by its path there. */
export type EvalFile = string | { text: string; executable: true };

/** One tool of an app, as the app's MCP server lists it. */
export interface EvalAppTool {
	name: string;
	description: string;
	/** The tool's text result. */
	result: string;
}

/** One of the owner's apps, served in process as the API's app route serves it. */
export interface EvalApp {
	/** The plugin's name: the server is `plugin-<name>`, its tools `mcp__plugin_<name>__<tool>`. */
	name: string;
	displayName: string;
	description: string;
	/** False: the route lists only `authenticate`, which asks the owner to connect the app. */
	connected: boolean;
	tools: EvalAppTool[];
}

/** What a Dev is: its folder (AGENTS.md, rules, memory, its own skills and their scripts) and its apps. */
export interface EvalDev {
	name: string;
	ownerName: string;
	/** By path under `/agent`, e.g. `AGENTS.md` or `skills/<name>/SKILL.md`. */
	files: Record<string, EvalFile>;
	apps?: EvalApp[];
}

export interface ScriptedCall {
	tool: string;
	args: Record<string, unknown>;
}

/** One answer of the scripted model: text, tool calls, or both. */
export interface ScriptedReply {
	text?: string;
	calls?: ScriptedCall[];
	/** Text the model's context must include when it gives this answer; a miss is a problem. */
	sees?: string[];
}

/** A text check: the text includes each of these, in this order. */
export type TextCheck = string[];

/** What must have happened in a turn. An absent field is not checked. */
export interface TurnExpect {
	state?: Exclude<StepState, "continue">;
	/** How many steps the turn took. */
	steps?: number;
	/** Tools the model called, in this order; other calls may come between. */
	tools?: string[];
	/** Tools that must not have been called. */
	notTools?: string[];
	/** Each tool result, by tool, that includes the text; in this order. */
	toolResults?: { tool: string; includes: string; isError?: boolean }[];
	/** Skills `load_skill` loaded with no error. */
	skillsLoaded?: string[];
	/** Commands that ran in the box (`process/start`), each matched by a part of it. */
	boxRan?: string[];
	/** False: the turn made no call to the box at all. */
	boxUsed?: boolean;
	/** Files in the Dev's folder after the turn, by path under `/agent`, with text each includes. */
	files?: Record<string, TextCheck>;
	/** What the posted replies include, in order. */
	replies?: TextCheck;
	/** Question cards posted, by title. */
	questions?: TextCheck;
	/** Connect cards shown, by the app's label. */
	connectCards?: string[];
	/** Background work recorded in the turn (commands, monitors, agents), each matched by a part of its description. */
	jobs?: string[];
	/** What helpers were told in or after this turn (their tasks, messages and resumes), in order. */
	helperSaw?: TextCheck;
	/** The session was rolled over after the turn, for this reason. */
	rollover?: RolloverReason | null;
	/** The note the closing session wrote includes this. */
	handover?: TextCheck;
	/** The turn's input includes this: a handover note, the chat's roster. */
	input?: TextCheck;
	/** The system prompt includes this: the Dev's AGENTS.md, its skills. */
	prompt?: TextCheck;
}

export interface EvalTurn {
	/** What the person (the owner) says. */
	says: string;
	/** A notice turn on the oldest background notice instead of `says`; it fails when none comes. */
	notice?: true;
	/** The scripted model's answers for helpers working in the background after this turn. */
	helpers?: ScriptedReply[];
	/** How many steps each background helper takes after this turn; all it needs when absent. */
	helperSteps?: number;
	/** A helper's step budget, as `stepBudgetMs` is the Dev's. */
	helperStepBudgetMs?: number;
	/** A notice turn: nobody waits on it. */
	kind?: "message" | "notice";
	/** Under the Dev's 10-minute default, a step ends after the tool round that passes it. The runner's clock moves 1 ms per read. */
	stepBudgetMs?: number;
	/** The scripted model's answers in this turn, across all its steps. A real model does not use them. */
	model: ScriptedReply[];
	/** The scripted model's handover note, when the session rolls over after this turn. */
	handover?: string;
	expect: TurnExpect;
}

/** A Dev definition, a conversation with it, and what must happen in each turn. */
export interface EvalCase {
	name: string;
	/** A known bug makes this case fail: why. The test then passes only while it still fails. */
	failing?: string;
	dev: EvalDev;
	/** Lower limits make a short conversation roll its session over. */
	rollover?: RolloverLimits;
	turns: EvalTurn[];
}
