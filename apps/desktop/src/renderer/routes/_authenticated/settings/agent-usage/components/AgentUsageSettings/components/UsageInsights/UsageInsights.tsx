import { useLingui } from "@lingui/react/macro";
import {
	formatCompactNumber,
	formatCurrency,
	formatPercent,
} from "@superset/i18n/format";
import type { RouterMember } from "renderer/hooks/host-service/useHostAgentRouter";
import { payerTotals } from "../../utils/payerTotals";

function Insight({
	value,
	label,
	detail,
}: {
	value: string;
	label: string;
	detail: string;
}) {
	return (
		<div className="min-w-0">
			<div className="text-2xl font-semibold tabular-nums tracking-tight">
				{value}
			</div>
			<div className="mt-1 text-sm">{label}</div>
			<div className="mt-1 wrap-anywhere text-xs text-muted-foreground">
				{detail}
			</div>
		</div>
	);
}

export function UsageInsights({ members }: { members: RouterMember[] }) {
	const { t } = useLingui();
	const payers = members.reduce(
		(sum, member) => {
			const totals = payerTotals(member.usage.byPaidBy);
			return {
				own: sum.own + totals.own,
				company: sum.company + totals.company,
				paradev: sum.paradev + totals.paradev,
			};
		},
		{ own: 0, company: 0, paradev: 0 },
	);
	const calls = payers.own + payers.company + payers.paradev;
	const cost = members.reduce((sum, member) => sum + member.usage.costUsd, 0);
	const withAccounts = members.filter((member) =>
		Object.values(member.agents).some((accounts) => accounts.length > 0),
	).length;
	const blocked = members.filter((member) => member.attention.length > 0);
	const own = formatCompactNumber(payers.own);
	const total = formatCompactNumber(calls);
	const company = formatCompactNumber(payers.company);
	const paradev = formatCompactNumber(payers.paradev);
	const blockedNames = blocked
		.slice(0, 2)
		.map((member) => member.name ?? member.email ?? "")
		.join(", ");

	return (
		<div className="grid gap-6 rounded-lg border p-5 @min-[26rem]/usage:grid-cols-2 @min-[52rem]/usage:grid-cols-4">
			<Insight
				value={
					calls > 0
						? formatPercent(payers.own / calls, { maximumFractionDigits: 0 })
						: "—"
				}
				label={t({ message: "of calls on people's own accounts" })}
				detail={t({ message: `${own} of ${total} calls` })}
			/>
			<Insight
				value={formatCurrency(cost)}
				label={t({ message: "estimated cost" })}
				detail={t({
					message: `${company} calls on company keys, ${paradev} paid by Paradev`,
				})}
			/>
			<Insight
				value={t({ message: `${withAccounts} of ${members.length}` })}
				label={t({ message: "people have their own accounts" })}
				detail={t({ message: "Claude Code, Codex or pdev" })}
			/>
			<Insight
				value={formatCompactNumber(blocked.length)}
				label={t({ message: "need attention" })}
				detail={
					blocked.length === 0
						? t({ message: "Everyone's accounts are working" })
						: blockedNames
				}
			/>
		</div>
	);
}
