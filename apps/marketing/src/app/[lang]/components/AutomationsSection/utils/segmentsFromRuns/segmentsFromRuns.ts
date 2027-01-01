import type {
	TrackGap,
	TrackSegment,
} from "@/app/[lang]/components/StateTrack";

export function segmentsFromRuns(
	runs: readonly (readonly [startCell: number, cells: number])[],
): (TrackSegment | TrackGap)[] {
	let end = 0;
	return runs.flatMap(([startCell, cells]) => {
		const gap = startCell - end;
		end = startCell + cells;
		const run: TrackSegment = ["working", cells];
		return gap > 0 ? [["idle", gap] as const, run] : [run];
	});
}
