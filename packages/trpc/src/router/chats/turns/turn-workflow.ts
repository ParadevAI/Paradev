import { createHook, FatalError, getStepMetadata, sleep } from "workflow";
import { fireTask } from "../tasks/chat-tasks";
import {
	claimTurn,
	finishTurn,
	isTurnSettled,
	startTurn,
	type TurnDeps,
	wakeForTurn,
} from "./engine";
import { runTurnFlow, type TurnOutcome } from "./flow";
import { runFunctionStep } from "./function-turn";
import {
	type HelperOutcome,
	type HelperRun,
	runHelperFlow,
} from "./helper-flow";
import {
	endHelper,
	runHelperStep,
	stopIdleDev,
	waitedHelpers,
} from "./helpers";
import { jobToken } from "./job-token";
import { checkJob, endJob } from "./job-watch";
import { type JobState, runJobWatch } from "./job-watch-flow";
import { turnRuntime } from "./loop-outside";
import { chatsTurnRuntime } from "./runtime";
import { fireTriggerRetry } from "./trigger-turns";

/** Hook tokens: the API resumes a waiting run by its turn's id. */
export const settledToken = (turnId: string) => `chats-turn-settled:${turnId}`;
export const freeToken = (turnId: string) => `chats-turn-free:${turnId}`;
export const agentsToken = (turnId: string) => `chats-turn-agents:${turnId}`;

function runtime(): TurnDeps {
	const deps = chatsTurnRuntime();
	if (!deps) throw new FatalError("Nothing runs Devs in this deployment");
	return deps;
}

async function claimStep(turnId: string) {
	"use step";
	return claimTurn(runtime(), turnId);
}

async function runtimeStep(turnId: string) {
	"use step";
	return turnRuntime(turnId);
}

async function functionStep(
	turnId: string,
	step: number,
	resumeInput?: string,
) {
	"use step";
	return runFunctionStep(
		runtime(),
		turnId,
		step,
		getStepMetadata().attempt,
		resumeInput,
	);
}

async function waitedStep(turnId: string, ids: string[]) {
	"use step";
	return waitedHelpers(runtime(), turnId, ids);
}

async function wakeStep(turnId: string) {
	"use step";
	return wakeForTurn(runtime(), turnId);
}

async function startStep(turnId: string) {
	"use step";
	return startTurn(runtime(), turnId);
}

async function isSettledStep(turnId: string) {
	"use step";
	return isTurnSettled(turnId);
}

async function finishStep(
	turnId: string,
	opts: { timedOut: boolean; error?: string },
) {
	"use step";
	return finishTurn(runtime(), turnId, {
		...opts,
		retried: getStepMetadata().attempt > 1,
	});
}

async function stopIfIdleStep(agentId: string) {
	"use step";
	return stopIdleDev(runtime(), agentId);
}

async function checkJobStep(agentId: string, jobId: string) {
	"use step";
	return checkJob(runtime(), agentId, jobId);
}

async function endJobStep(agentId: string, jobId: string) {
	"use step";
	await endJob(runtime(), agentId, jobId);
}

async function helperStep(run: HelperRun, step: number) {
	"use step";
	return runHelperStep(runtime(), run, step, getStepMetadata().attempt);
}

async function endHelperStep(run: HelperRun, outcome: HelperOutcome) {
	"use step";
	await endHelper(runtime(), run, outcome);
}

async function fireTaskStep(taskId: string, version: number) {
	"use step";
	await fireTask(runtime(), taskId, version);
}

async function triggerRetryStep(triggerId: string) {
	"use step";
	await fireTriggerRetry(runtime(), triggerId);
}

const FREE_RECHECK_MS = 60_000;

/** One turn as a durable run: it outlives the request that started it, and its waits cost nothing. */
export async function turnWorkflow(turnId: string): Promise<TurnOutcome> {
	"use workflow";
	// Both hooks exist from the first step on, so a signal sent while a step runs is kept.
	const settled = createHook<null>({ token: settledToken(turnId) });
	const free = createHook<null>({ token: freeToken(turnId) });
	const freeEvents = free[Symbol.asyncIterator]();
	const agents = createHook<null>({ token: agentsToken(turnId) });
	const agentEvents = agents[Symbol.asyncIterator]();
	let nextAgents: Promise<unknown> | null = null;
	// One pending wait on `free` at a time: a wait that lost to the re-check timer keeps the next event.
	let nextFree: Promise<unknown> | null = null;
	const settledOnce = settled.then(() => true);
	return runTurnFlow(turnId, {
		claim: claimStep,
		runtime: runtimeStep,
		step: functionStep,
		waited: waitedStep,
		async untilAgents(ms) {
			nextAgents ??= agentEvents.next().then(() => {
				nextAgents = null;
			});
			await Promise.race([nextAgents, settledOnce, sleep(ms)]);
		},
		wake: wakeStep,
		start: startStep,
		isSettled: isSettledStep,
		finish: finishStep,
		async untilFree(ms) {
			nextFree ??= freeEvents.next().then(() => {
				nextFree = null;
			});
			// The hook wakes the run: the timer only covers a lost signal, and each pass is a paid step.
			await Promise.race([nextFree, sleep(Math.max(ms, FREE_RECHECK_MS))]);
		},
		untilSettled: (ms) =>
			Promise.race([settledOnce, sleep(ms).then(() => false)]),
	}).catch((error: unknown) => {
		console.error(`[chats] turn ${turnId}: its run failed:`, error);
		throw error;
	});
}

/** After a turn: waits out the idle timeout, then stops the box unless the Dev worked since. */
export async function idleStopWorkflow(
	agentId: string,
	afterMs: number,
): Promise<boolean> {
	"use workflow";
	await sleep(afterMs);
	return stopIfIdleStep(agentId);
}

/** One background job: waits for its end, by the box's event or by asking the box, then tells the Dev. */
export async function jobWatchWorkflow(
	agentId: string,
	jobId: string,
): Promise<JobState> {
	"use workflow";
	// Every accepted event, an exit or a matched line, resumes it after the job's row is written.
	const events = createHook<unknown>({ token: jobToken(agentId, jobId) });
	const eventIterator = events[Symbol.asyncIterator]();
	// One pending wait on the hook at a time: a wait that lost to the backoff keeps the next event.
	let nextEvent: Promise<boolean> | null = null;
	return runJobWatch({
		untilEvent(ms) {
			nextEvent ??= eventIterator.next().then(() => {
				nextEvent = null;
				return true;
			});
			return Promise.race([nextEvent, sleep(ms).then(() => false)]);
		},
		check: () => checkJobStep(agentId, jobId),
		end: () => endJobStep(agentId, jobId),
	});
}

/** One turn of a helper, beside the Dev's turns: its steps on the helper's session, then its notice. */
export async function agentRunWorkflow(run: HelperRun): Promise<HelperOutcome> {
	"use workflow";
	return runHelperFlow({
		step: (step) => helperStep(run, step),
		end: (outcome) => endHelperStep(run, outcome),
	});
}

/** A task's time: sleeps until then and fires it. A task that changed since is left alone by `fireTask`. */
export async function taskRunWorkflow(
	taskId: string,
	version: number,
	at: string,
): Promise<void> {
	"use workflow";
	await sleep(new Date(at));
	await fireTaskStep(taskId, version);
}

/** A trigger's one late retry: sleeps until then and queues a turn for its events that still wait. */
export async function triggerRetryWorkflow(
	triggerId: string,
	at: string,
): Promise<void> {
	"use workflow";
	await sleep(new Date(at));
	await triggerRetryStep(triggerId);
}
