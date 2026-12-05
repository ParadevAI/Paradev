"use client";

import { Plural, Trans } from "@lingui/react/macro";
import type { HeldLine } from "@superset/shared/cloud-usage-display";
import type { ReactNode } from "react";
import { cn } from "../../../../../../lib/utils";
import { SEGMENT_COLORS } from "../../constants";

interface AllowanceLinesProps {
	lines: HeldLine[];
	seats: number | null;
	format: (usd: number) => string;
	usedTotal: string;
	/** Null without an allowance. */
	held: string | null;
	over: string | null;
	usedLabel?: ReactNode;
}

export function AllowanceLines({
	lines,
	seats,
	format,
	usedTotal,
	held,
	over,
	usedLabel,
}: AllowanceLinesProps) {
	const label = (line: HeldLine): ReactNode => {
		switch (line.kind) {
			case "included":
				return seats === null ? (
					<Trans>Included with the plan</Trans>
				) : (
					<Plural
						value={seats}
						one="Included with # seat"
						other="Included with # seats"
					/>
				);
			case "freeCredits":
				return <Trans>Free credits</Trans>;
			case "bought":
				return <Trans>Bought credits</Trans>;
		}
	};
	const ofTotal = (used: string, total: string) => (
		<Trans>
			{used} of {total}
		</Trans>
	);
	const swatch = (kind: keyof typeof SEGMENT_COLORS) => (
		<span
			aria-hidden
			className={cn("size-2 rounded-sm", SEGMENT_COLORS[kind])}
		/>
	);
	return (
		<dl className="text-sm tabular-nums">
			{lines.map((line) => (
				<div key={line.kind} className="flex justify-between gap-4 py-1">
					<dt className="flex items-center gap-2">
						{swatch(line.kind)}
						{label(line)}
					</dt>
					<dd>{ofTotal(format(line.used.usd), format(line.total.usd))}</dd>
				</div>
			))}
			{over && (
				<div className="flex justify-between gap-4 py-1 text-warning">
					<dt className="flex items-center gap-2">
						{swatch("over")}
						<Trans>Overage</Trans>
					</dt>
					<dd>{over}</dd>
				</div>
			)}
			<div className="flex justify-between gap-4 py-1 font-medium">
				<dt>{usedLabel ?? <Trans>Used</Trans>}</dt>
				<dd>{held ? ofTotal(usedTotal, held) : usedTotal}</dd>
			</div>
		</dl>
	);
}
