import { resumeHook, start } from "workflow/api";
import type { TaskRuns, TurnRuns } from "./engine";
import type { TurnOutcome } from "./flow";
import {
	agentRunWorkflow,
	agentsToken,
	freeToken,
	idleStopWorkflow,
	jobWatchWorkflow,
	settledToken,
	taskRunWorkflow,
	triggerRetryWorkflow,
	turnWorkflow,
} from "./turn-workflow";

/** A hook that is gone or not made yet: the run checks the database again anyway. */
export const resumeIfWaiting = (token: string, payload: unknown = null) =>
	resumeHook(token, payload).then(
		() => {},
		() => {},
	);

/** Turns as workflow runs: what a deployment uses, where no process outlives a request. */
export function workflowTurnRuns(idleTimeoutMs: number): TurnRuns {
	return {
		async start(turnId) {
			const run = await start(turnWorkflow, [turnId]);
			return { outcome: () => run.returnValue as Promise<TurnOutcome> };
		},
		async idleStop(agentId) {
			await start(idleStopWorkflow, [agentId, idleTimeoutMs + 1_000]);
		},
		settled: (turnId) => resumeIfWaiting(settledToken(turnId)),
		free: (turnId) => resumeIfWaiting(freeToken(turnId)),
		wakeQueued: (turnId) =>
			resumeHook(freeToken(turnId), null).then(
				() => true,
				(error: unknown) =>
					!(error instanceof Error && error.name === "HookNotFoundError"),
			),
		agentsEnded: (turnId) => resumeIfWaiting(agentsToken(turnId)),
		async watchJob(agentId, jobId) {
			await start(jobWatchWorkflow, [agentId, jobId]);
		},
		async retryTrigger(triggerId, at) {
			await start(triggerRetryWorkflow, [triggerId, at.toISOString()]);
		},
		async runHelper(run) {
			await start(agentRunWorkflow, [run]);
		},
	};
}

/** Tasks' times as workflow runs that sleep until then. */
export function workflowTaskRuns(swept = false): TaskRuns {
	return {
		swept,
		async schedule(taskId, version, at) {
			await start(taskRunWorkflow, [taskId, version, at.toISOString()]);
		},
	};
}
