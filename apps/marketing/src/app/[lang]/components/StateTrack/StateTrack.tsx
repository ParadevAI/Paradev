import type { CSSProperties } from "react";
import type { WorkspaceState } from "@/lib/workspace-states";

export const TRACK_CELL_PX = 7;

const STATE_COLORS: Record<WorkspaceState, string> = {
	working: "text-amber-500",
	attention: "text-warning",
	finished: "text-success",
	review: "text-sky-500",
	merged: "text-violet-500",
};

export type TrackSegment = readonly [state: WorkspaceState, cells: number];
export type TrackGap = readonly [state: "idle", cells: number];

interface StateTrackProps {
	segments: readonly (TrackSegment | TrackGap)[];
	/** Shifts the activity shape so that two tracks never look the same. */
	shapeOffset?: number;
}

export function StateTrack({ segments, shapeOffset = 0 }: StateTrackProps) {
	let end = 0;

	return (
		<span aria-hidden="true" className="relative block h-[26px]">
			{segments.map(([state, cells]) => {
				const start = end;
				end += cells;
				if (state === "idle") return null;
				return (
					<span
						key={start}
						className={`agent-track-segment absolute inset-y-0 ${STATE_COLORS[state]} ${state === "working" ? "agent-track-segment-active" : ""}`}
						style={
							{
								"--start": start,
								"--cells": cells,
								"--shape-offset": shapeOffset,
							} as CSSProperties
						}
					/>
				);
			})}
		</span>
	);
}
