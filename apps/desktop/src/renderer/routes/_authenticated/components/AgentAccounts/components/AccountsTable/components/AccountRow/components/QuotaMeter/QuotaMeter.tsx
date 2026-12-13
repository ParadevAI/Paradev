import { cn } from "@superset/ui/utils";
import {
	QUOTA_METER_FILL_CLASS,
	quotaMeterTone,
} from "renderer/utils/usage/quotaMeterTone";
import { segmentFills } from "./utils/segmentFills";

const SEGMENTS = 7;

export function QuotaMeter({ usedPercent }: { usedPercent: number }) {
	const used = Math.min(Math.max(usedPercent, 0), 100);
	const fill = QUOTA_METER_FILL_CLASS[quotaMeterTone(usedPercent)];
	return (
		<span className="inline-flex items-center gap-1.5">
			<span className="inline-flex gap-px">
				{segmentFills(used, SEGMENTS).map((segmentFill, index) => (
					<span
						// biome-ignore lint/suspicious/noArrayIndexKey: fixed-length meter
						key={index}
						className="relative h-2.5 w-[3px] overflow-hidden rounded-[1px] bg-muted"
					>
						{segmentFill > 0 && (
							<span
								className={cn("absolute inset-x-0 bottom-0", fill)}
								style={{ height: `${segmentFill * 100}%` }}
							/>
						)}
					</span>
				))}
			</span>
			<span className="text-[11px] tabular-nums">{used}%</span>
		</span>
	);
}
