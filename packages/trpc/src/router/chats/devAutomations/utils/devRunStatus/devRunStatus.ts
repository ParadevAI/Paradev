import type { automationRuns, chatsTurns } from "@superset/db/schema";

export type DevRunStatus = "queued" | "running" | "succeeded" | "failed";

type Run = Pick<typeof automationRuns.$inferSelect, "status" | "error">;
type Turn = Pick<
	typeof chatsTurns.$inferSelect,
	"status" | "error" | "superseded"
>;

/** A Dev automation run's status, read from its turn; a run with no turn has only its own. */
export function devRunStatus(
	run: Run,
	turn: Turn | null,
): { status: DevRunStatus; error: string | null } {
	if (!turn) {
		return run.status === "dispatching"
			? { status: "queued", error: null }
			: { status: "failed", error: run.error ?? "it got no turn" };
	}
	if (turn.status === "queued") return { status: "queued", error: null };
	if (turn.status === "running") return { status: "running", error: null };
	if (turn.error) return { status: "failed", error: turn.error };
	if (turn.superseded) return { status: "failed", error: "it was cancelled" };
	return { status: "succeeded", error: null };
}
