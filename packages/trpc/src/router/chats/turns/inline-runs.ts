import {
	claimTurn,
	finishTurn,
	isTurnSettled,
	startTurn,
	type TurnDeps,
	type TurnRuns,
	wakeForTurn,
} from "./engine";
import { runTurnFlow } from "./flow";
import { runFunctionStep } from "./function-turn";
import { runHelperFlow } from "./helper-flow";
import {
	endHelper,
	runHelperStep,
	stopIdleDev,
	waitedHelpers,
} from "./helpers";
import { checkJob, endJob, runJobWatch } from "./job-watch";
import { turnRuntime } from "./loop-outside";
import { fireTriggerRetry } from "./trigger-turns";

/** In this process a step is never retried: each runs once, as the Workflow's first attempt. */
const FIRST_ATTEMPT = 1;

/** A wake-up that is kept when it fires before anyone waits for it. */
function signal() {
	let fired = false;
	let wake: (() => void) | null = null;
	return {
		fire() {
			fired = true;
			wake?.();
		},
		wait(ms: number) {
			if (fired) {
				fired = false;
				return Promise.resolve(true);
			}
			return new Promise<boolean>((resolve) => {
				const timer = setTimeout(() => {
					wake = null;
					resolve(false);
				}, ms);
				(timer as { unref?: () => void }).unref?.();
				wake = () => {
					clearTimeout(timer);
					wake = null;
					fired = false;
					resolve(true);
				};
			});
		},
	};
}

/**
 * Turn runs in this process: the real steps and flow, with in-memory signals
 * and timers for the waits. A run is lost if the process stops, so this suits
 * one long-lived process (local development, tests), not serverless requests.
 */
export function inlineTurnRuns(getDeps: () => TurnDeps): TurnRuns & {
	/** Resolves when every run started so far has ended. */
	idle(): Promise<void>;
} {
	const signals = new Map<
		string,
		{
			settled: ReturnType<typeof signal>;
			free: ReturnType<typeof signal>;
			agents: ReturnType<typeof signal>;
		}
	>();
	const of = (turnId: string) => {
		let entry = signals.get(turnId);
		if (!entry) {
			entry = { settled: signal(), free: signal(), agents: signal() };
			signals.set(turnId, entry);
		}
		return entry;
	};
	const pending = new Set<Promise<unknown>>();
	const running = new Set<string>();
	return {
		async start(turnId) {
			const deps = getDeps();
			of(turnId);
			running.add(turnId);
			const run = runTurnFlow(turnId, {
				claim: (id) => claimTurn(deps, id),
				runtime: (id) => turnRuntime(id),
				step: (id, step, resumeInput) =>
					runFunctionStep(deps, id, step, FIRST_ATTEMPT, resumeInput),
				waited: (id, ids) => waitedHelpers(deps, id, ids),
				untilAgents: async (ms) => {
					const { agents, settled } = of(turnId);
					await Promise.race([agents.wait(ms), settled.wait(ms)]);
				},
				wake: (id) => wakeForTurn(deps, id),
				start: (id) => startTurn(deps, id),
				isSettled: (id) => isTurnSettled(id),
				finish: (id, opts) => finishTurn(deps, id, opts),
				untilFree: async (ms) => {
					await of(turnId).free.wait(ms);
				},
				untilSettled: (ms) => of(turnId).settled.wait(ms),
			}).finally(() => {
				signals.delete(turnId);
				running.delete(turnId);
			});
			const tracked = run.catch((error: unknown) =>
				console.error(`[chats] turn ${turnId} failed:`, error),
			);
			pending.add(tracked);
			void tracked.finally(() => pending.delete(tracked));
			return { outcome: () => run };
		},
		async idleStop(agentId) {
			const deps = getDeps();
			const timer = setTimeout(() => {
				void stopIdleDev(deps, agentId).catch((error: unknown) =>
					console.error(`[chats] idle stop of ${agentId} failed:`, error),
				);
			}, deps.idleTimeoutMs + 1_000);
			(timer as { unref?: () => void }).unref?.();
		},
		async watchJob(agentId, jobId) {
			const deps = getDeps();
			// No event reaches a run in this process: the backoff finds the end.
			void runJobWatch({
				untilEvent: (ms) => signal().wait(ms),
				check: () => checkJob(deps, agentId, jobId),
				end: () => endJob(deps, agentId, jobId),
			}).catch((error: unknown) =>
				console.error(`[chats] job ${jobId} of ${agentId} failed:`, error),
			);
		},
		async retryTrigger(triggerId, at) {
			const deps = getDeps();
			const timer = setTimeout(
				() => {
					void fireTriggerRetry(deps, triggerId).catch((error: unknown) =>
						console.error(
							`[chats] trigger ${triggerId}: the retry failed:`,
							error,
						),
					);
				},
				Math.max(0, at.getTime() - Date.now()),
			);
			(timer as { unref?: () => void }).unref?.();
		},
		async runHelper(run) {
			const deps = getDeps();
			const tracked = runHelperFlow({
				step: (step) => runHelperStep(deps, run, step, FIRST_ATTEMPT),
				end: (outcome) => endHelper(deps, run, outcome),
			}).catch((error: unknown) =>
				console.error(`[chats] helper ${run.sessionId} failed:`, error),
			);
			pending.add(tracked);
			void tracked.finally(() => pending.delete(tracked));
		},
		async agentsEnded(turnId) {
			signals.get(turnId)?.agents.fire();
		},
		async settled(turnId) {
			of(turnId).settled.fire();
		},
		async free(turnId) {
			of(turnId).free.fire();
		},
		async wakeQueued(turnId) {
			if (!running.has(turnId)) return false;
			of(turnId).free.fire();
			return true;
		},
		async idle() {
			while (pending.size > 0) await Promise.all([...pending]);
		},
	};
}
