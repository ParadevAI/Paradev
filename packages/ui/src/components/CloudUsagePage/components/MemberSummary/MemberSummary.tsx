"use client";

import { Plural, Trans } from "@lingui/react/macro";
import type { PricedMetrics } from "../../utils/priced";
import { AllowanceCard } from "../AllowanceCard";

export function MemberSummary({
	total,
	workspaces: count,
}: {
	total: PricedMetrics;
	/** Null until the workspaces are counted. */
	workspaces: number | null;
}) {
	return (
		<AllowanceCard
			metered={{ gbHours: total.gbHours, usd: total.usageUsd }}
			ratePerGbHour={null}
			allowance={null}
			unavailable={[]}
			seats={null}
			usedLabel={
				count === null ? (
					<Trans>Used by you</Trans>
				) : (
					<Plural
						value={count}
						one="Used by you in # workspace"
						other="Used by you in # workspaces"
					/>
				)
			}
		/>
	);
}
