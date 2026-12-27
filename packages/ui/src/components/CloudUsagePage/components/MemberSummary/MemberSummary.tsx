"use client";

import { Plural, Trans } from "@lingui/react/macro";
import { Card, CardHeader, CardTitle } from "../../../ui/card";
import { BOX } from "../../constants";
import { useUsageFormat } from "../../hooks/useUsageFormat";
import type { CloudMetrics, UsageSpan } from "../../types";
import type { Priced } from "../../utils/priced";

export function MemberSummary({
	total,
	workspaces: count,
	span,
}: {
	total: Priced<CloudMetrics>;
	/** Null until the workspaces are counted. */
	workspaces: number | null;
	span: UsageSpan;
}) {
	const { dollars } = useUsageFormat();
	const used = dollars(total.usageUsd);

	return (
		<Card className={BOX}>
			<CardHeader>
				<CardTitle
					role="heading"
					aria-level={3}
					className="text-base font-normal tabular-nums"
				>
					<span className="font-semibold">
						<Trans>{used} used by you</Trans>
					</span>{" "}
					{count !== null && (
						<span className="text-muted-foreground">
							{span === "period" ? (
								<Plural
									value={count}
									one="in # workspace this period"
									other="in # workspaces this period"
								/>
							) : span === "range" ? (
								<Plural
									value={count}
									one="in # workspace"
									other="in # workspaces"
								/>
							) : (
								<Plural
									value={count}
									one="in # workspace in the last 30 days"
									other="in # workspaces in the last 30 days"
								/>
							)}
						</span>
					)}
				</CardTitle>
			</CardHeader>
		</Card>
	);
}
