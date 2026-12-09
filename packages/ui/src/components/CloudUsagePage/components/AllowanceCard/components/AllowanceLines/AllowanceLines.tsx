"use client";

import { Plural, Trans } from "@lingui/react/macro";
import type { HeldLine } from "@superset/shared/cloud-usage-display";
import type { ReactNode } from "react";
import { cn } from "../../../../../../lib/utils";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemGroup,
	ItemTitle,
} from "../../../../../ui/item";
import { SEGMENT_COLORS } from "../../constants";

interface AllowanceLinesProps {
	lines: HeldLine[];
	seats: number | null;
	format: (usd: number) => string;
	over: string | null;
	/** "x of y" only when the plan holds an amount; an unlimited plan holds none. */
	held: boolean;
}

export function AllowanceLines({
	lines,
	seats,
	format,
	over,
	held,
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
	const row = (line: HeldLine) => {
		const used = format(line.used.usd);
		const total = format(line.total.usd);
		return (
			<Item
				key={line.kind}
				role="listitem"
				size="sm"
				className="border-x-0 px-0"
			>
				<ItemContent>
					<ItemTitle className="font-normal">
						<span
							aria-hidden
							className={cn("size-2 rounded-[2px]", SEGMENT_COLORS[line.kind])}
						/>
						{label(line)}
					</ItemTitle>
				</ItemContent>
				<ItemActions className="tabular-nums">
					{held ? (
						<Trans>
							{used} of {total}
						</Trans>
					) : (
						used
					)}
				</ItemActions>
			</Item>
		);
	};
	return (
		<ItemGroup>
			{lines.map(row)}
			{over && (
				<Item
					role="listitem"
					size="sm"
					className="border-x-0 px-0 text-warning"
				>
					<ItemContent>
						<ItemTitle className="font-normal">
							<span
								aria-hidden
								className={cn("size-2 rounded-[2px]", SEGMENT_COLORS.over)}
							/>
							<Trans>Overage</Trans>
						</ItemTitle>
					</ItemContent>
					<ItemActions className="tabular-nums">{over}</ItemActions>
				</Item>
			)}
		</ItemGroup>
	);
}
