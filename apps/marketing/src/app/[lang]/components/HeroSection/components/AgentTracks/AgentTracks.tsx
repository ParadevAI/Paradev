"use client";

import type { CSSProperties } from "react";
import { AGENT_RUNS, LOOP_TICKS } from "@/lib/agent-runs";
import { AgentTrackRow } from "./components/AgentTrackRow";
import { StatusBar } from "./components/StatusBar";
import { useTrackClock } from "./hooks/useTrackClock";
import { stateAtTick } from "./utils/stateAtTick";

export function AgentTracks() {
	const { containerRef, tick, isRunning, isPaused, togglePaused } =
		useTrackClock<HTMLDivElement>(LOOP_TICKS);
	const states = AGENT_RUNS.map(({ past, upcoming }) =>
		stateAtTick(past, upcoming, tick),
	);

	return (
		<div ref={containerRef} style={{ "--tick": tick } as CSSProperties}>
			<ul className="border-border border-t">
				{AGENT_RUNS.map((run, row) => (
					<AgentTrackRow
						key={run.task}
						run={run}
						row={row}
						state={states[row] ?? "working"}
						isRunning={isRunning}
					/>
				))}
			</ul>
			<StatusBar
				states={states}
				isPaused={isPaused}
				onTogglePaused={togglePaused}
			/>
		</div>
	);
}
