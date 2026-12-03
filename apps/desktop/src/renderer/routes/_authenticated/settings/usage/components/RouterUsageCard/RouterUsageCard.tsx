import { useLingui } from "@lingui/react/macro";
import { formatCompactNumber, formatCurrency } from "@superset/i18n/format";
import { useHostRouterUsage } from "renderer/hooks/host-service/useHostAgentRouter";

export function RouterUsageCard({ hostUrl }: { hostUrl: string | null }) {
	const { t } = useLingui();
	const query = useHostRouterUsage(hostUrl, 30);
	if (!query.data || query.data.totals.requests === 0) return null;
	const { totals, byAgent, byPaidBy } = query.data;
	const paid = (key: string) =>
		byPaidBy.find((row) => row.paidBy === key)?.requests ?? 0;
	const own = formatCompactNumber(paid("subscription") + paid("personal_key"));
	const calls = formatCompactNumber(totals.requests);
	const tokens = formatCompactNumber(totals.tokens);
	const cost = formatCurrency(totals.costUsd);
	const agents = byAgent
		.map((row) => `${row.agent} ${formatCompactNumber(row.requests)}`)
		.join(" · ");

	return (
		<section className="rounded-md border px-3 py-2.5">
			<div className="text-xs font-medium">
				{t({ message: "Agent calls through Paradev's router, last 30 days" })}
			</div>
			<div className="mt-1 text-xs text-muted-foreground tabular-nums">
				{t({
					message: `${calls} calls · ${tokens} tokens · ${cost} estimated · ${own} on your own accounts`,
				})}
			</div>
			{agents && (
				<div className="mt-0.5 text-xs text-muted-foreground tabular-nums">
					{agents}
				</div>
			)}
		</section>
	);
}
