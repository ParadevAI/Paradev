import type { StepState } from "@superset/dev-runtime/runTurnStep";
import { MAX_STEPS } from "./flow";

/** One turn of a helper: the work its Dev sent it, run on the Dev's box in the helper's session. */
export interface HelperRun {
	agentId: string;
	groupId: string;
	/** The helper's session, which is also its id and its job's id. */
	sessionId: string;
	name: string;
	/** This turn's own id, for its step keys in the session log. */
	turnId: string;
	/** The Dev's turn that sent the work: its person is charged, and its token reaches the apps. */
	parentTurnId: string;
	userId: string | null;
	prompt: string;
	startedAt: string;
}

export interface HelperStepResult {
	state: StepState;
	answer?: string;
	error?: string;
}

/** How a helper's turn ended; `cancelled` when its job was ended from outside. */
export type HelperOutcome =
	| { answer: string }
	| { error: string }
	| { cancelled: true };

export interface HelperFlow {
	step(step: number): Promise<HelperStepResult>;
	end(outcome: HelperOutcome): Promise<void>;
}

const STEP_FAILED = "a step of it kept failing";
const TOO_LONG = "it took too long";

/** A helper's turn, start to end: its steps one after another, then its end. It takes no claim on the Dev. */
export async function runHelperFlow(flow: HelperFlow): Promise<HelperOutcome> {
	// Called unbound: a workflow step called as a method has its `this` serialized as an argument.
	const { step, end } = flow;
	let outcome: HelperOutcome = { error: TOO_LONG };
	for (let next = 0; next < MAX_STEPS; next++) {
		let result: HelperStepResult;
		try {
			result = await step(next);
		} catch {
			outcome = { error: STEP_FAILED };
			break;
		}
		if (result.state === "continue") continue;
		outcome =
			result.state === "superseded"
				? { cancelled: true }
				: result.state === "failed"
					? { error: result.error ?? STEP_FAILED }
					: { answer: result.answer ?? "" };
		break;
	}
	await end(outcome);
	return outcome;
}
