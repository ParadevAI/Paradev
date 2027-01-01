import { useLingui } from "@lingui/react/macro";
import { AgentLogo } from "@/app/[lang]/components/AgentLogo";
import { StateGlyph } from "@/app/[lang]/components/StateGlyph";
import { StateTrack, TRACK_CELL_PX } from "@/app/[lang]/components/StateTrack";
import { TrackRail } from "@/app/[lang]/components/TrackRail";
import type { AgentRun } from "@/lib/agent-runs";
import {
	WORKSPACE_STATE_LABELS,
	type WorkspaceState,
} from "@/lib/workspace-states";
import { WorkingSpinner } from "../WorkingSpinner";

const SHAPE_STRIDE = 29;
const ROW_DELAY_MS = 40;

interface AgentTrackRowProps {
	run: AgentRun;
	row: number;
	state: WorkspaceState;
	isRunning: boolean;
}

export function AgentTrackRow({
	run,
	row,
	state,
	isRunning,
}: AgentTrackRowProps) {
	const { t } = useLingui();
	const { task, agent, agentName, pullRequest, past, upcoming } = run;
	const pastCells = past.reduce((total, [, cells]) => total + cells, 0);
	const hasPullRequest = state === "review" || state === "merged";

	return (
		<li className="border-border/60 border-b max-sm:nth-[n+7]:hidden">
			<div className="mx-auto grid max-w-7xl grid-cols-[0.75rem_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2.5 px-6 py-3 max-[359px]:grid-cols-[0.75rem_minmax(0,1fr)] sm:h-[46px] sm:grid-cols-[0.75rem_12.5rem_minmax(0,1fr)_10.5rem] sm:px-8 sm:py-0 lg:grid-cols-[0.75rem_13.5rem_8.5rem_minmax(0,1fr)_10.5rem] xl:grid-cols-[0.75rem_15rem_11.25rem_minmax(0,1fr)_10.5rem]">
				{isRunning && state === "working" ? (
					<WorkingSpinner />
				) : (
					<StateGlyph state={state} />
				)}
				<span className="truncate text-foreground text-sm">{task}</span>
				<span className="hidden items-center gap-2 text-muted-foreground text-sm lg:flex">
					<AgentLogo agent={agent} />
					{agentName}
				</span>
				<TrackRail className="justify-self-end max-sm:order-last max-sm:col-span-full max-sm:justify-self-start">
					<span
						className="absolute top-0 right-0"
						style={{
							width: pastCells * TRACK_CELL_PX,
							translate: `calc(var(--tick, 0) * -${TRACK_CELL_PX}px)`,
							transition: `translate 0s ${row * ROW_DELAY_MS}ms`,
						}}
					>
						<StateTrack
							segments={[...past, ...upcoming]}
							shapeOffset={row * SHAPE_STRIDE}
						/>
					</span>
				</TrackRail>
				<span
					// Without a key, Chrome counts each new label as a layout shift.
					key={state}
					className="text-right font-mono text-muted-foreground text-xs tabular-nums max-[359px]:col-start-2 max-[359px]:-mt-1.5 max-[359px]:text-left"
				>
					{t(WORKSPACE_STATE_LABELS[state])}
					{hasPullRequest && pullRequest && ` #${pullRequest}`}
				</span>
			</div>
		</li>
	);
}
