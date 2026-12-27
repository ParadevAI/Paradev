import { cn } from "@superset/ui/utils";
import {
	QUOTA_METER_FILL_CLASS,
	quotaMeterTone,
} from "renderer/utils/usage/quotaMeterTone";

const SEGMENTS = 7;

export function QuotaMeter({ usedPercent }: { usedPercent: number }) {
	const used = Math.min(Math.max(usedPercent, 0), 100);
	const filled = Math.round((used / 100) * SEGMENTS);
	const fill = QUOTA_METER_FILL_CLASS[quotaMeterTone(usedPercent)];
	return (
		<span className="inline-flex items-center gap-1.5">
			<span className="inline-flex gap-px @max-[38rem]/priority:hidden">
				{Array.from({ length: SEGMENTS }, (_, index) => (
					<span
						// biome-ignore lint/suspicious/noArrayIndexKey: fixed-length meter
						key={index}
						className={cn(
							"h-2.5 w-[3px] rounded-[1px]",
							index < filled ? fill : "bg-muted",
						)}
					/>
				))}
			</span>
			<span className="text-[11px] tabular-nums">{used}%</span>
		</span>
	);
}
