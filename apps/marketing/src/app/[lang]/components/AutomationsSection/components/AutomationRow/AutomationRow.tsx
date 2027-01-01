import { useLingui } from "@lingui/react/macro";
import Image from "next/image";
import type { CSSProperties } from "react";
import { StateGlyph } from "@/app/[lang]/components/StateGlyph";
import { StateTrack } from "@/app/[lang]/components/StateTrack";
import { TrackRail } from "@/app/[lang]/components/TrackRail";
import { type Automation, CELLS_PER_WEEK } from "../../constants";
import { segmentsFromRuns } from "../../utils/segmentsFromRuns";

const ONE_WEEK_WIDE = {
	"--track-unit": `calc(100cqi / ${CELLS_PER_WEEK})`,
} as CSSProperties;

interface AutomationRowProps {
	automation: Automation;
	shapeOffset: number;
}

export function AutomationRow({ automation, shapeOffset }: AutomationRowProps) {
	const { t } = useLingui();
	const { name, icon: Icon, trigger, runs, lastRun, isRunning } = automation;

	return (
		<li className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 border-border/60 border-b py-4 lg:h-14 lg:py-0 lg:grid-cols-[1rem_9rem_11rem_minmax(0,1fr)_7rem] xl:grid-cols-[1rem_10rem_16rem_minmax(0,1fr)_7rem]">
			{"image" in Icon ? (
				<Image
					src={Icon.image}
					alt=""
					width={16}
					height={16}
					className="brightness-0 invert"
				/>
			) : (
				<Icon aria-hidden="true" className="size-4 text-foreground" />
			)}
			<span className="font-mono text-foreground text-sm">{name}</span>
			<span className="text-muted-foreground text-sm max-lg:hidden">
				{t(trigger)}
			</span>
			<TrackRail className="max-lg:order-last max-lg:col-span-full">
				<span style={ONE_WEEK_WIDE}>
					<StateTrack
						segments={segmentsFromRuns(runs)}
						shapeOffset={shapeOffset}
					/>
				</span>
			</TrackRail>
			<span className="flex items-center justify-end gap-2 whitespace-nowrap text-right font-mono text-muted-foreground text-xs">
				{isRunning && <StateGlyph state="working" />}
				{t(lastRun)}
			</span>
		</li>
	);
}
