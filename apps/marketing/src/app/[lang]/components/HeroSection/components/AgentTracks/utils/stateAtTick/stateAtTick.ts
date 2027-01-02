import type { TrackSegment } from "@/app/[lang]/components/StateTrack";
import type { WorkspaceState } from "@/lib/workspace-states";

export function stateAtTick(
	past: readonly TrackSegment[],
	upcoming: readonly TrackSegment[],
	tick: number,
): WorkspaceState {
	let state = past[past.length - 1]?.[0] ?? "working";
	let start = 0;
	for (const [nextState, cells] of upcoming) {
		if (start >= tick) break;
		state = nextState;
		start += cells;
	}
	return state;
}
