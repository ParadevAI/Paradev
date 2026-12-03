"use client";

import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import {
	finiteSeatLimit,
	offersYearlyDiscount,
	PLAN_PRICE_CURRENCY,
	type PlanFamily,
	planForInterval,
	seatPricePerMonth,
} from "@superset/shared/billing";
import { Button } from "@superset/ui/button";
import { Switch } from "@superset/ui/switch";
import { cn } from "@superset/ui/utils";

const MEMBERS_UP_TO = msg({
	message: "{count, plural, one {Up to # member} other {Up to # members}}",
});

interface PlanListProps {
	catalog: PlanFamily[];
	onFreePlan: boolean;
	currentFamily: string | null;
	subscriptionInterval: "month" | "year" | null;
	isYearly: boolean;
	onYearlyChange: (yearly: boolean) => void;
	highlightedFamily?: string | null;
	canChangePlan: boolean;
	isBusy: boolean;
	loadFailed: boolean;
	onRetry: () => void;
	onSelect: (family: PlanFamily) => void;
}

export function PlanList({
	catalog,
	onFreePlan,
	currentFamily,
	subscriptionInterval,
	isYearly,
	onYearlyChange,
	highlightedFamily,
	canChangePlan,
	isBusy,
	loadFailed,
	onRetry,
	onSelect,
}: PlanListProps) {
	const { t, i18n } = useLingui();
	const { formatCurrency, formatNumber } = useFormat();

	return (
		<div className="space-y-4">
			<div>
				<div className="text-sm font-medium">
					{onFreePlan ? (
						<Trans>Upgrade your plan</Trans>
					) : (
						<Trans>Change plan</Trans>
					)}
				</div>
				<div className="mt-1 text-sm text-muted-foreground">
					<Trans>
						Every paid plan includes Paradev Mobile and automations. Plans with
						cloud workspaces give your team one shared pool of GB-hours.
					</Trans>
				</div>
			</div>
			{loadFailed && (
				<div className="flex items-center gap-3 text-sm text-muted-foreground">
					<Trans>Could not load plans.</Trans>
					<Button size="sm" variant="outline" onClick={onRetry}>
						<Trans>Retry</Trans>
					</Button>
				</div>
			)}
			{catalog.some(offersYearlyDiscount) && (
				<div className="flex items-center gap-2 text-sm text-muted-foreground">
					<Switch
						checked={isYearly}
						onCheckedChange={onYearlyChange}
						aria-label={t({ message: "Billed yearly" })}
					/>
					{isYearly ? (
						<Trans>Billed yearly</Trans>
					) : (
						<Trans>Billed monthly</Trans>
					)}
				</div>
			)}
			{catalog.length > 0 && (
				<div className="divide-y rounded-md border">
					{catalog.map((family) => {
						const price = formatCurrency(
							seatPricePerMonth(family, isYearly),
							PLAN_PRICE_CURRENCY,
							{ minimumFractionDigits: 0 },
						);
						const gbHours = family.advertisedGbHoursPerSeat
							? formatNumber(family.advertisedGbHoursPerSeat)
							: null;
						const memberCap = finiteSeatLimit(family.maxSeats);
						const isCurrent =
							family.family === currentFamily &&
							(subscriptionInterval === null ||
								planForInterval(family, isYearly)?.interval ===
									subscriptionInterval);
						return (
							<div
								key={family.family}
								className={cn(
									"flex items-center justify-between gap-4 p-4",
									family.family === highlightedFamily &&
										!isCurrent &&
										"bg-accent/60 ring-2 ring-inset ring-primary",
								)}
							>
								<div className="min-w-0">
									<div className="text-sm font-medium">{family.name}</div>
									<div className="mt-1 text-sm text-muted-foreground">
										{gbHours ? (
											<Trans>
												{price} per user/month, {gbHours} cloud GB-hours per
												seat each month
											</Trans>
										) : (
											<Trans>{price} per user/month</Trans>
										)}
									</div>
									{memberCap !== null && (
										<div className="text-sm text-muted-foreground">
											{i18n._({
												...MEMBERS_UP_TO,
												values: { count: memberCap },
											})}
										</div>
									)}
								</div>
								{canChangePlan && (
									<Button
										size="sm"
										className="shrink-0"
										variant={isCurrent ? "secondary" : "default"}
										disabled={isCurrent || isBusy}
										onClick={() => onSelect(family)}
									>
										{isCurrent ? (
											<Trans>Current plan</Trans>
										) : onFreePlan ? (
											<Trans>Upgrade</Trans>
										) : (
											<Trans>Switch plan</Trans>
										)}
									</Button>
								)}
							</div>
						);
					})}
				</div>
			)}
			{!canChangePlan && (
				<p className="text-sm text-muted-foreground">
					<Trans>
						Only an organization owner can change the plan. Ask yours to
						upgrade.
					</Trans>
				</p>
			)}
		</div>
	);
}
