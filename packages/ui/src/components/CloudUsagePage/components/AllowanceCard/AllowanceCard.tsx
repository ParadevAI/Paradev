"use client";

import {
	type Amount,
	type CloudAllowance,
	cloudUsageDisplay,
} from "@superset/shared/cloud-usage-display";
import type { ReactNode } from "react";
import { cn } from "../../../../lib/utils";
import { Card, CardContent } from "../../../ui/card";
import { BOX } from "../../constants";
import { useUsageFormat } from "../../hooks/useUsageFormat";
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
	seats: number | null;
	/** The label of the total row; "Used" by default. */
	usedLabel?: ReactNode;
}

export function AllowanceCard({
	metered,
	ratePerGbHour,
	allowance,
	unavailable,
	seats,
	usedLabel,
}: AllowanceCardProps) {
	const { dollarsFor } = useUsageFormat();
	const shown = cloudUsageDisplay(
		unavailable.some((item) => item.reason === "not_read") ? null : allowance,
		metered,
		ratePerGbHour,
	);
	const dollars = dollarsFor([
		shown.used.usd,
		...(shown.held ? [shown.held.usd] : []),
		...(shown.over ? [shown.over.usd] : []),
		...shown.lines.flatMap((line) => [line.used.usd, line.total.usd]),
	]);
	const used = dollars(shown.used.usd);
	const held = shown.held && dollars(shown.held.usd);
	const segments = shown.held
		? [
				...shown.lines.map((line) => ({ kind: line.kind, usd: line.used.usd })),
				...(shown.over ? [{ kind: "over" as const, usd: shown.over.usd }] : []),
			]
		: [{ kind: "included" as const, usd: shown.used.usd }];
	const scale = Math.max(shown.held?.usd ?? 0, shown.used.usd) || 1;

	return (
		<Card className={cn(BOX, "py-4")}>
			<CardContent className="space-y-3">
				<div
					role="img"
					aria-label={held ? `${used} / ${held}` : used}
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
				<AllowanceLines
					lines={shown.lines}
					seats={seats}
					format={dollars}
					usedTotal={used}
					held={held}
					over={shown.over && dollars(shown.over.usd)}
					usedLabel={usedLabel}
				/>
			</CardContent>
		</Card>
	);
}
