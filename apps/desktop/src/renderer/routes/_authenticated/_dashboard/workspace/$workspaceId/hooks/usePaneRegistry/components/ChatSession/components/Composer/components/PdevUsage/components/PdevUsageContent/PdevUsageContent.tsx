import { Trans } from "@lingui/react/macro";
import { formatCurrency } from "@superset/i18n/format";
import { cn } from "@superset/ui/utils";
import { formatResetLabel } from "renderer/utils/usage/formatResetIn";
import type { PdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";
import {
	QUOTA_METER_FILL_CLASS,
	quotaMeterTone,
} from "renderer/utils/usage/quotaMeterTone";

export function PdevUsageContent({
	windows,
	costUsd,
	now,
}: {
	windows: PdevUsageAccount["windows"];
	/** What this session cost so far; null before its first answer. */
	costUsd: number | null;
	now: Date;
}) {
	const cost = costUsd === null ? null : formatCurrency(costUsd, "USD");
	return (
		<>
			{cost && (
				<p className="mt-2 text-muted-foreground text-xs tabular-nums">
					<Trans>Session cost: {cost}</Trans>
				</p>
			)}
			{windows.map((window) => {
				const spent = formatCurrency(window.spentUsd, "USD");
				const limit = formatCurrency(window.limitUsd, "USD");
				return (
					<div key={window.id} className="mt-3 border-t pt-3">
						<p className="text-muted-foreground text-xs">{window.label}</p>
						<p className="mt-1 font-medium text-sm tabular-nums">
							<Trans>
								{spent} of {limit} used
							</Trans>
						</p>
						<div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-muted">
							<div
								className={cn(
									"h-full rounded-full",
									QUOTA_METER_FILL_CLASS[quotaMeterTone(window.usedPercent)],
								)}
								style={{ width: `${Math.max(window.usedPercent, 1)}%` }}
							/>
						</div>
						{window.resetsAt && (
							<p className="mt-1.5 text-muted-foreground text-xs">
								{formatResetLabel(window.resetsAt, now)}
							</p>
						)}
					</div>
				);
			})}
		</>
	);
}
