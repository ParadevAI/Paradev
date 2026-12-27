import type { BoxCommands } from "@superset/dev-runtime/boxClient";
import type { TurnApp } from "./app-access";

/** A Dev's running sandbox. */
export interface Box {
	id: string;
	/** Where the box's runner listens, as the API reaches it. */
	url: string;
	expiresAt?: Date;
}

export interface WakeOptions {
	boxId: string;
	/** Added by the box's network proxy to its requests to the API. It never enters the box. */
	credential: string;
	env: Record<string, string>;
	/** Files to write into the Dev's folder before the box starts, by path there. */
	files?: Record<string, string>;
}

/** Where Devs run: one box per Dev, woken for a turn and stopped when idle. */
export interface BoxProvider {
	/** Longer than any wake takes: the time a server may hold the Dev's wake lease. */
	wakeBudgetMs?: number;
	/** Only the server with the Dev's wake lease calls it: it may remove a box that does not answer. */
	wake(agentId: string, opts: WakeOptions): Promise<Box>;
	/** The Dev's running box, or null when it has none. A box that is up may be a few seconds old, unless `fresh`. */
	status(agentId: string, opts?: { fresh?: boolean }): Promise<Box | null>;
	stop(agentId: string): Promise<void>;
	/** Stops the Dev's box and removes its folder for good: the Dev is gone. */
	destroy(agentId: string): Promise<void>;
	/**
	 * Removes files from the Dev's folder, by path there; `*` matches within a
	 * name. The box may be running or stopped.
	 */
	removeFiles(agentId: string, paths: string[]): Promise<void>;
	/**
	 * Text files from the Dev's folder, by path there: the text, cut at
	 * `maxBytes`, or null for one that is not there. `*` matches within a
	 * name, and a pattern gives only the files it matches. The box may be
	 * running or stopped.
	 */
	readFiles(
		agentId: string,
		paths: string[],
		maxBytes: number,
	): Promise<Record<string, string | null>>;
	/** Scripts and files in the Dev's running box. A call fails when the box is not running. */
	commands(agentId: string): BoxCommands;
}

export interface TurnStart {
	turnId: string;
	agentId: string;
	groupId: string;
	/** The chat's session on the box: one per chat, so a Dev keeps each conversation apart. */
	sessionId: string;
	text: string;
	/** Ask the Dev once, when it ends with words but no reply, whether they were meant for the chat. */
	checkReply: boolean;
	/**
	 * The turn is in the owner's 1:1 with their own Dev: the only chat where
	 * the box loads what the Dev keeps privately about its owner.
	 */
	ownerOneToOne: boolean;
	/**
	 * Another Dev asks this owner's Dev something: the box answers from the
	 * owner's notes, under a rule to share only what was asked.
	 */
	devAsk: boolean;
	/** The apps the Dev may use this turn, each served by the API with its owner's access. */
	apps: TurnApp[];
	/** The chat around the turn: its latest messages, oldest first, and who is in it. */
	chat: {
		recent: { line: string; seen: boolean }[];
		roster: string;
	};
}

/** The API's side of the runner inside a box. A started turn reports back by replying and settling. */
export interface RunnerClient {
	start(box: Box, turn: TurnStart): Promise<void>;
	cancel(box: Box, opts: { sessionId: string }): Promise<void>;
	/** Whether the box has work running that outlives its turns. */
	busy(box: Box): Promise<boolean>;
}
