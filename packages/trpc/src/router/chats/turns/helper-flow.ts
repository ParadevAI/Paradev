import type { StepState } from "@superset/dev-runtime/runTurnStep";
import { MAX_STEPS } from "./flow";

/** One run of a helper: the work its Dev sent it, run on the Dev's box in the helper's session. */
export interface HelperRun {
	agentId: string;
	groupId: string;
	/** The thread the work is for; absent in runs from before threads. */
	threadId?: string | null;
	/** The helper's session, which is also its id and its job's id. */
	sessionId: string;
	/** Its type: researcher, planner, writer or reviewer. */
	type: string;
	/** This run's own id, for its step keys in the session log. */
	turnId: string;
	/** The Dev's turn that sent the work: its person is charged, and its token reaches the apps. */
	parentTurnId: string;
	userId: string | null;
	/** Its first input: the task, or the Dev's next message to it. */
	prompt: string;
	startedAt: string;
	/** Model calls and time the run may take. */
	budget: { steps: number; timeMs: number };
}

export interface HelperStepResult {
	state: StepState;
	answer?: string;
	error?: string;
	/** The step's model calls. */
	modelCalls?: number;
}

/** How a helper's run ended; `cancelled` when its job was ended from outside. */
export type HelperOutcome = (
	| { answer: string }
	/** `answer` is what it had so far when its limit stopped it. */
	| { error: string; answer?: string }
	| { cancelled: true }
) & { steps?: number };

export interface HelperFlow {
	step(step: number): Promise<HelperStepResult>;
	end(outcome: HelperOutcome): Promise<void>;
}

const STEP_FAILED = "a step of it kept failing";
const TOO_LONG = "it took too long";

/** A helper's run, start to end: its steps one after another, then its end. It takes no claim on the Dev. */
export async function runHelperFlow(flow: HelperFlow): Promise<HelperOutcome> {
	// Called unbound: a workflow step called as a method has its `this` serialized as an argument.
	const { step, end } = flow;
	let outcome: HelperOutcome = { error: TOO_LONG };
	let steps = 0;
	for (let next = 0; next < MAX_STEPS; next++) {
		let result: HelperStepResult;
		try {
			result = await step(next);
		} catch {
			outcome = { error: STEP_FAILED };
			break;
		}
		steps += result.modelCalls ?? 0;
		if (result.state === "continue") continue;
		outcome =
			result.state === "superseded"
				? { cancelled: true }
				: result.state === "failed"
					? {
							error: result.error ?? STEP_FAILED,
							...(result.answer !== undefined ? { answer: result.answer } : {}),
						}
					: { answer: result.answer ?? "" };
		break;
	}
	const ended = { ...outcome, steps };
	await end(ended);
	return ended;
}
