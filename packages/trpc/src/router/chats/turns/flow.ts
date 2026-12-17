import type { StepState } from "@superset/dev-runtime/runTurnStep";
import type { TurnRuntime } from "./loop-outside";

/** How long a turn may run before it is stopped. */
export const TURN_MAX_MS = 30 * 60_000;
/** A queued turn is woken when its Dev frees up; this re-check covers a wake-up that got lost. */
const FREE_RECHECK_MS = 5_000;
/** A running turn is woken by the runner's callback; this re-check covers a callback whose wake-up got lost. */
const SETTLED_RECHECK_MS = 60_000;
/** A function turn's steps; at the step budget, these cover more than a turn's time. */
export const MAX_STEPS = 12;
/** A step that failed on every attempt. */
const STEP_FAILED = "a step of it kept failing";

/** How a turn ended: the Dev's final text, why it failed, or that a newer message replaced it. */
export type TurnOutcome =
	| { answer: string }
	| { error: string; busy?: true }
	| { cancelled: true };

/** A claim: the turn runs now, waits for its Dev, or is over. */
export type Claim =
	| { kind: "run"; runtime?: TurnRuntime | null }
	| { kind: "wait" }
	| { kind: "done"; outcome: TurnOutcome };

export interface TurnFlow {
	claim(turnId: string): Promise<Claim>;
	/** What the turn runs on, from its row. */
	runtime(turnId: string): Promise<TurnRuntime | null>;
	/** One step of a function turn: `continue` until the turn ends. */
	step(turnId: string, step: number): Promise<StepState>;
	wake(turnId: string): Promise<boolean>;
	start(turnId: string): Promise<boolean>;
	/** Whether the turn has settled or was superseded, by the database, for when a wake-up got lost. */
	isSettled(turnId: string): Promise<boolean>;
	finish(
		turnId: string,
		opts: { timedOut: boolean; error?: string },
	): Promise<TurnOutcome>;
	/** Resolves when the Dev may have freed up, or after `ms`. */
	untilFree(ms: number): Promise<void>;
	/** True when the turn settled or was superseded, false after `ms`. */
	untilSettled(ms: number): Promise<boolean>;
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
		for (let next = 0; next < MAX_STEPS; next++) {
			let state: StepState;
			try {
				state = await step(turnId, next);
			} catch {
				return finish(turnId, { timedOut: false, error: STEP_FAILED });
			}
			if (state !== "continue") return finish(turnId, { timedOut: false });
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
