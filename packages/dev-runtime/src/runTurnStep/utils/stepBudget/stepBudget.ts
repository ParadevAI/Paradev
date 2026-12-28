import { STEP_BUDGET_MS } from "../../../definition/definition.ts";

/** pi's agent: `finishTurn` runs after each tool round, before the next model request. */
export interface TurnAgent<
	Turn extends { toolResults: readonly unknown[] },
	D,
> {
	finishTurn?: (turn: Turn, signal?: AbortSignal) => D | Promise<D>;
}

export interface StepStop {
	readonly ended: boolean;
}

/**
 * Ends the run after the tool round in progress when `shouldStop` says so. Every tool call then has its result and
 * no model request is cut off. In pi 1.8 only `finishTurn` can end the loop; `turn_end` cannot.
 */
export function endAfterToolRound<
	Turn extends { toolResults: readonly unknown[] },
	D,
>(
	agent: TurnAgent<Turn, D>,
	shouldStop: () => boolean | Promise<boolean>,
): StepStop {
	let ended = false;
	const inner = agent.finishTurn;
	agent.finishTurn = async (turn, signal) => {
		const decision = (await inner?.call(agent, turn, signal)) as D;
		const action = (decision as { action?: string } | undefined)?.action;
		if (action === "end" || turn.toolResults.length === 0) return decision;
		if (!(await shouldStop())) return decision;
		ended = true;
		return { action: "end" } as D;
	};
	return {
		get ended() {
			return ended;
		},
	};
}

/** Ends the step after the tool round in progress once `budgetMs` has passed since this call. */
export function stepBudget<Turn extends { toolResults: readonly unknown[] }, D>(
	agent: TurnAgent<Turn, D>,
	options: { budgetMs?: number; now?: () => number } = {},
): StepStop {
	const now = options.now ?? Date.now;
	const budgetMs = options.budgetMs ?? STEP_BUDGET_MS;
	const startedAt = now();
	return endAfterToolRound(agent, () => now() - startedAt >= budgetMs);
}
