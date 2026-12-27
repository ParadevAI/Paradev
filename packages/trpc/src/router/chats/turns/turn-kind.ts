import type { chatsTurns } from "@superset/db/schema";
import type { TurnStepInput } from "@superset/dev-runtime/runTurnStep";

type TurnRow = typeof chatsTurns.$inferSelect;

/** The kind of turn a step runs: another Dev's question, or a turn nobody waits on (a notice, an automation's run). */
export function stepTurnKind(
	turn: Pick<TurnRow, "parentTurnId" | "startedBy">,
): TurnStepInput["turn"]["kind"] {
	if (turn.parentTurnId) return "ask";
	if (turn.startedBy === "notice") return "notice";
	if (turn.startedBy === "automation") return "automation";
	return undefined;
}
