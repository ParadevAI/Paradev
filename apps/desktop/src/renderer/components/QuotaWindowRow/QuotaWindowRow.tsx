import { Trans } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import type { UsageQuotaWindow } from "renderer/hooks/host-service/useHostUsageQuota";
import { useNow } from "renderer/hooks/useNow";
import {
	formatResetIn,
	formatResetLabel,
} from "renderer/utils/usage/formatResetIn";
import {
	QUOTA_METER_FILL_CLASS,
	quotaMeterTone,
} from "renderer/utils/usage/quotaMeterTone";

export function QuotaWindowRow({
	window,
	className,
	showLeft = false,
}: {
	window: UsageQuotaWindow;
	className?: string;
	showLeft?: boolean;
}) {
	const now = useNow(60_000);
	const percent = Math.min(window.usedPercent, 100);
	const left = 100 - percent;
	return (
		<div
			className={cn(
				"grid items-center gap-2",
				showLeft
					? "grid-cols-[minmax(0,9rem)_1fr_4.5rem_5rem]"
					: "grid-cols-[minmax(0,9rem)_1fr_2.5rem_5rem]",
				className,
			)}
		>
			<span className="truncate text-[11px] text-muted-foreground">
				{window.label}
			</span>
			<div className="h-1 w-full overflow-hidden rounded-full bg-muted">
				<div
					className={cn(
						"h-full rounded-full",
						QUOTA_METER_FILL_CLASS[quotaMeterTone(window.usedPercent)],
					)}
					style={{ width: `${Math.max(showLeft ? left : percent, 1)}%` }}
				/>
			</div>
			<span className="text-right text-[11px] tabular-nums">
				{showLeft ? <Trans>{left}% left</Trans> : `${window.usedPercent}%`}
			</span>
			<span
				className="text-right text-[11px] text-muted-foreground tabular-nums"
				title={
					window.resetsAt ? formatResetLabel(window.resetsAt, now) : undefined
				}
			>
				{window.resetsAt ? `↺ ${formatResetIn(window.resetsAt, now)}` : ""}
			</span>
		</div>
	);
}
