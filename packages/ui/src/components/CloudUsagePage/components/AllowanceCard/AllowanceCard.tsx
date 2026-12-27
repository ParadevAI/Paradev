"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import {
	type Amount,
	type CloudAllowance,
	cloudUsageDisplay,
} from "@superset/shared/cloud-usage-display";
import type { ReactNode } from "react";
import {
	Card,
	CardAction,
	CardContent,
	CardHeader,
	CardTitle,
} from "../../../ui/card";
import { BOX } from "../../constants";
import { useUsageFormat } from "../../hooks/useUsageFormat";
import type { UsageSpan } from "../../types";
import { AllowanceLines } from "./components/AllowanceLines";
import { SEGMENT_COLORS } from "./constants";

interface AllowanceCardProps {
	/** Our own count of the range's usage, shown when billing gives no breakdown. */
	metered: Amount;
	/** The organization's price of one GB-hour, from `cloud.periods.list`. */
	ratePerGbHour: number | null;
	/** Null for a past period. */
	allowance: CloudAllowance | null;
	/** What billing could not give; a `not_read` entry means no breakdown yet. */
	unavailable: readonly { reason: string }[];
	span: UsageSpan;
	billing: ReactNode;
	seats: number | null;
}

export function AllowanceCard({
	metered,
	ratePerGbHour,
	allowance,
	unavailable,
	span,
	billing,
	seats,
}: AllowanceCardProps) {
	const { t } = useLingui();
	const { dollarsFor } = useUsageFormat();
	const shown = cloudUsageDisplay(
		unavailable.some((item) => item.reason === "not_read") ? null : allowance,
		metered,
		ratePerGbHour,
	);
	const dollars = dollarsFor(
		[
			shown.used.usd,
			...(shown.held ? [shown.held.usd] : []),
			...(shown.over ? [shown.over.usd] : []),
			...shown.lines.flatMap((line) => [line.used.usd, line.total.usd]),
		],
		shown.held ? 100 : 1,
	);
	const used = dollars(shown.used.usd);
	const held = shown.held ? dollars(shown.held.usd) : null;
	const over = shown.over ? dollars(shown.over.usd) : null;
	const segments = [
		...shown.lines.map((line) => ({ kind: line.kind, usd: line.used.usd })),
		...(shown.over ? [{ kind: "over" as const, usd: shown.over.usd }] : []),
	];
	const scale = Math.max(shown.held?.usd ?? 0, shown.used.usd) || 1;

	return (
		<Card className={BOX}>
			<CardHeader className="items-center">
				<CardTitle
					role="heading"
					aria-level={3}
					className="flex flex-wrap items-baseline gap-x-1.5 text-base font-normal tabular-nums"
				>
					<span className="font-semibold">
						<Trans>{used} used</Trans>
					</span>
					{span !== "range" && (
						<span className="text-muted-foreground">
							{over ? (
								<Trans>
									of {held}{" "}
									<span className="whitespace-nowrap text-warning">
										({over} overage)
									</span>
								</Trans>
							) : held ? (
								<Trans>of {held}</Trans>
							) : span === "period" ? (
								<Trans>in this period</Trans>
							) : (
								<Trans>in the last 30 days</Trans>
							)}
						</span>
					)}
				</CardTitle>
				<CardAction className="-mr-2.5">{billing}</CardAction>
			</CardHeader>
			{shown.lines.length > 0 && (
				<CardContent className="space-y-3">
					{held && (
						<div
							role="img"
							aria-label={
								over
									? t`${used} used of ${held} (${over} overage)`
									: t`${used} used of ${held}`
							}
							className="flex h-2.5 overflow-hidden rounded-full bg-foreground/15"
						>
							{segments.map((segment) => (
								<span
									key={segment.kind}
									className={SEGMENT_COLORS[segment.kind]}
									style={{ width: `${(segment.usd / scale) * 100}%` }}
								/>
							))}
						</div>
					)}
					<AllowanceLines
						lines={shown.lines}
						seats={seats}
						format={dollars}
						over={over}
						held={held !== null}
					/>
				</CardContent>
			)}
		</Card>
	);
}
