import type { AgentFile } from "@superset/dev-runtime/agentFiles";
import type { StepState } from "@superset/dev-runtime/runTurnStep";
import { waitedInput } from "@superset/dev-runtime/subagents";
import type { TurnRuntime } from "./loop-outside";

/** How long a turn may run before it is stopped. */
export const TURN_MAX_MS = 30 * 60_000;
/** The longest one step runs: the time limit of the function that runs it. */
const STEP_MAX_MS = 800_000;
/** A turn queued or running for longer than this lost its run: no turn waits or runs that long. */
export const STALE_TURN_MS = TURN_MAX_MS + STEP_MAX_MS + 60_000;
/** A queued turn is woken when its Dev frees up; this re-check covers a wake-up that got lost. */
const FREE_RECHECK_MS = 5_000;
/** A running turn is woken by the runner's callback; this re-check covers a callback whose wake-up got lost. */
const SETTLED_RECHECK_MS = 60_000;
/** A turn that waits for its helpers is woken when one ends; this re-check covers a lost wake-up and the move to the background. */
export const AGENTS_RECHECK_MS = 30_000;
/** A function turn's steps; at the step budget, these cover more than a turn's time. */
export const MAX_STEPS = 12;
/** A step that failed on every attempt. */
const STEP_FAILED = "a step of it kept failing";

const errorLine = (error: unknown) =>
	(error instanceof Error ? error.message : String(error)).split("\n")[0];

/** How a turn ended: the Dev's final text, why it failed, or that a newer message replaced it. */
export type TurnOutcome =
	| { answer: string }
	| { error: string; busy?: true }
	| { cancelled: true };

/** A step's end; `waiting` names the helpers the turn waits for before its next step. */
export interface StepResult {
	state: StepState;
	waiting?: string[];
	/** How long the turn may still run: its helpers are waited for no longer. */
	leftMs?: number;
	/** The turn reached its time limit before the step ran. */
	timedOut?: true;
	/** The turn's reply was posted before the step failed: the turn is done. */
	replied?: true;
	/** The Dev's files as the step read them, for the turn's next step. */
	files?: AgentFile[];
}

/** How a turn ends. `logged`: its last step wrote the turn's end to the session's log. */
export interface FinishOptions {
	timedOut: boolean;
	error?: string;
	logged?: boolean;
	/** The turn posted its reply before its error: the error stays on the turn, and no note says it couldn't reply. */
	replied?: boolean;
}

/** A claim: the turn runs now, waits for its Dev, or is over. */
export type Claim =
	| { kind: "run"; runtime?: TurnRuntime | null }
	| { kind: "wait" }
	| { kind: "done"; outcome: TurnOutcome };

export interface TurnFlow {
	claim(turnId: string): Promise<Claim>;
	/** What the turn runs on, from its row. */
	runtime(turnId: string): Promise<TurnRuntime | null>;
	/** One step of a function turn: `continue` or `waiting` until the turn ends. `files`: from the step before. */
	step(
		turnId: string,
		step: number,
		resumeInput?: string,
		files?: AgentFile[],
	): Promise<StepResult>;
	/** The results of the helpers the turn waits for, or null while one still works. */
	waited(turnId: string, ids: string[]): Promise<string[] | null>;
	/** Resolves when a helper the turn waits for may have ended, the turn was superseded, or after `ms`. */
	untilAgents(ms: number): Promise<void>;
	wake(turnId: string): Promise<boolean>;
	start(turnId: string): Promise<boolean>;
	/** Whether the turn has settled or was superseded, by the database, for when a wake-up got lost. */
	isSettled(turnId: string): Promise<boolean>;
	finish(turnId: string, opts: FinishOptions): Promise<TurnOutcome>;
	/** Resolves when the Dev may have freed up, or after `ms`. */
	untilFree(ms: number): Promise<void>;
	/** True when the turn settled or was superseded, false after `ms`. */
	untilSettled(ms: number): Promise<boolean>;
}

/** A second run of a turn fails with this when the first run still holds the turn's hooks. */
const heldByAnotherRun = (error: unknown) =>
	typeof error === "object" &&
	error !== null &&
	"name" in error &&
	error.name === "HookConflictError";

/** A turn's run that fails outside its steps: `end` ends the turn, unless another run holds it, and the run still fails. */
export async function endTurnOnFailure<T>(
	turnId: string,
	run: Promise<T>,
	end: (turnId: string) => Promise<unknown>,
): Promise<T> {
	try {
		return await run;
	} catch (error) {
		console.error(`[chats] turn ${turnId}: its run failed:`, error);
		if (!heldByAnotherRun(error)) {
			await end(turnId).catch((failure: unknown) =>
				console.error(`[chats] turn ${turnId} was not ended:`, failure),
			);
		}
		throw error;
	}
}

/**
 * One turn, start to end: claim the Dev (waiting while it runs another turn),
 * then run it and finish. A box turn wakes its box, hands the turn to the
 * runner and waits for the runner's callback. A function turn runs its steps
 * here, one after another, until one ends the turn.
 */
export async function runTurnFlow(
	turnId: string,
	flow: TurnFlow,
): Promise<TurnOutcome> {
	// Called unbound: a workflow step called as a method has its `this` serialized as an argument.
	const {
		claim,
		runtime,
		step,
		waited,
		untilAgents,
		wake,
		start,
		isSettled,
		finish,
		untilFree,
		untilSettled,
	} = flow;
	let claimed = await claim(turnId);
	while (claimed.kind === "wait") {
		await untilFree(FREE_RECHECK_MS);
		claimed = await claim(turnId);
	}
	if (claimed.kind === "done") return claimed.outcome;
	if ((claimed.runtime ?? (await runtime(turnId))) === "function") {
		let resumeInput: string | undefined;
		let files: AgentFile[] | undefined;
		for (let next = 0; next < MAX_STEPS; next++) {
			let result: StepResult;
			try {
				result = await step(turnId, next, resumeInput, files);
			} catch (error) {
				console.error(`[chats] turn ${turnId}: step ${next} failed:`, error);
				return finish(turnId, {
					timedOut: false,
					error: `${STEP_FAILED}: ${errorLine(error)}`,
				});
			}
			resumeInput = undefined;
			files = result.files;
			if (result.timedOut) return finish(turnId, { timedOut: true });
			if (result.state === "waiting") {
				const ids = result.waiting ?? [];
				const waitMaxMs = Math.min(TURN_MAX_MS, result.leftMs ?? TURN_MAX_MS);
				let parts = await waited(turnId, ids);
				for (let waitedMs = 0; parts === null; waitedMs += AGENTS_RECHECK_MS) {
					if (waitedMs >= waitMaxMs) return finish(turnId, { timedOut: true });
					await untilAgents(AGENTS_RECHECK_MS);
					if (await isSettled(turnId))
						return finish(turnId, { timedOut: false });
					parts = await waited(turnId, ids);
				}
				resumeInput = waitedInput(parts);
				continue;
			}
			if (result.state !== "continue")
				return finish(turnId, {
					timedOut: false,
					logged: true,
					...(result.replied ? { replied: true } : {}),
				});
		}
		return finish(turnId, { timedOut: true });
	}
	if (!(await wake(turnId)) || !(await start(turnId))) {
		return finish(turnId, { timedOut: false });
	}
	for (let waited = 0; waited < TURN_MAX_MS; waited += SETTLED_RECHECK_MS) {
		if ((await untilSettled(SETTLED_RECHECK_MS)) || (await isSettled(turnId))) {
			return finish(turnId, { timedOut: false });
		}
	}
	return finish(turnId, { timedOut: true });
}
