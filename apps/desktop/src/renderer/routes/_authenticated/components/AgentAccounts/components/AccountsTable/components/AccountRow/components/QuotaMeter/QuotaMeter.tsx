import { cn } from "@superset/ui/utils";
import {
	QUOTA_METER_FILL_CLASS,
	quotaMeterTone,
} from "renderer/utils/usage/quotaMeterTone";

const SEGMENTS = 7;

export function QuotaMeter({ usedPercent }: { usedPercent: number }) {
	const left = Math.max(0, 100 - Math.min(usedPercent, 100));
	const filled = Math.round((left / 100) * SEGMENTS);
	const fill = QUOTA_METER_FILL_CLASS[quotaMeterTone(usedPercent)];
	return (
		<span className="inline-flex items-center gap-1.5">
			<span className="inline-flex gap-px">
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
			<span className="text-[11px] tabular-nums">{left}%</span>
		</span>
	);
}
