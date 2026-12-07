"use client";

import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { DEFAULT_LOCALE } from "@superset/i18n/locales";
import { useFormat } from "@superset/i18n/react";
import {
	finiteSeatLimit,
	offersYearlyDiscount,
	PLAN_PRICE_CURRENCY,
	type PlanFamily,
	planForInterval,
	seatPricePerMonth,
} from "@superset/shared/billing";
import { COMPANY } from "@superset/shared/constants";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { Switch } from "@superset/ui/switch";
import { cn } from "@superset/ui/utils";
import { ArrowUpRight, Loader2Icon } from "lucide-react";
import posthog from "posthog-js";
import type { ReactNode } from "react";
import { env } from "@/env";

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
	/** Null until membership loads. */
	canChangePlan: boolean | null;
	isBusy: boolean;
	pendingFamily?: string | null;
	loadFailed: boolean;
	onRetry: () => void;
	onSelect: (family: PlanFamily) => void;
	currentPlanAction?: ReactNode;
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
	pendingFamily = null,
	loadFailed,
	onRetry,
	onSelect,
	currentPlanAction,
}: PlanListProps) {
	const { t, i18n } = useLingui();
	const { formatCurrency, formatNumber } = useFormat();
	const pricingUrl = `${env.NEXT_PUBLIC_MARKETING_URL}${
		i18n.locale === DEFAULT_LOCALE ? "" : `/${i18n.locale}`
	}/pricing`;

	return (
		<div className="space-y-4">
			<div>
				<div className="flex items-baseline justify-between gap-4">
					<div className="text-sm font-medium">
						{onFreePlan ? (
							<Trans>Upgrade your plan</Trans>
						) : (
							<Trans>Change plan</Trans>
						)}
					</div>
					<a
						href={pricingUrl}
						target="_blank"
						rel="noreferrer"
						className="inline-flex shrink-0 items-center gap-1 text-sm text-muted-foreground hover:text-foreground hover:underline"
					>
						<Trans>Compare plans</Trans>
						<ArrowUpRight className="size-3.5" aria-hidden />
					</a>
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
					const isCurrentFamily = family.family === currentFamily;
					const isCurrent =
						isCurrentFamily &&
						(subscriptionInterval === null ||
							planForInterval(family, isYearly)?.interval ===
								subscriptionInterval);
					const changesInterval = isCurrentFamily && !isCurrent;
					const isPending = family.family === pendingFamily;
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
											{price} per user/month, {gbHours} cloud GB-hours per seat
											each month
										</Trans>
									) : (
										<Trans>{price} per user/month</Trans>
									)}
								</div>
								{memberCap !== null ? (
									<div className="text-sm text-muted-foreground">
										{i18n._({
											...MEMBERS_UP_TO,
											values: { count: memberCap },
										})}
									</div>
								) : (
									family.maxSeats !== null && (
										<div className="text-sm text-muted-foreground">
											<Trans>Unlimited members</Trans>
										</div>
									)
								)}
							</div>
							{isCurrent && currentPlanAction ? (
								<div className="min-w-32 shrink-0 [&>*]:w-full">
									{currentPlanAction}
								</div>
							) : (
								canChangePlan === true && (
									<Button
										size="sm"
										className="min-w-32 shrink-0"
										variant={
											isCurrent
												? "secondary"
												: onFreePlan || changesInterval
													? "default"
													: "outline"
										}
										disabled={isCurrent || isBusy}
										aria-busy={isPending}
										onClick={() => onSelect(family)}
									>
										{isPending && (
											<SpinningIcon
												icon={Loader2Icon}
												aria-hidden
												className="size-4 animate-spin"
											/>
										)}
										{isCurrent ? (
											<Trans>Current plan</Trans>
										) : changesInterval ? (
											isYearly ? (
												<Trans>Change to Annual</Trans>
											) : (
												<Trans>Change to Monthly</Trans>
											)
										) : onFreePlan ? (
											<Trans>Upgrade</Trans>
										) : (
											<Trans>Switch plan</Trans>
										)}
									</Button>
								)
							)}
						</div>
					);
				})}
				<div className="flex items-center justify-between gap-4 p-4">
					<div className="min-w-0">
						<div className="text-sm font-medium">
							<Trans>Enterprise</Trans>
						</div>
						<div className="mt-1 text-sm text-muted-foreground">
							<Trans>Custom pricing</Trans>
						</div>
						<div className="text-sm text-muted-foreground">
							<Trans>SAML SSO & SCIM provisioning</Trans>
						</div>
					</div>
					<Button
						asChild
						size="sm"
						variant="outline"
						className="min-w-32 shrink-0"
					>
						<a
							href={COMPANY.MAIL_TO}
							onClick={() =>
								posthog.capture("enterprise_trial_requested", {
									source: "billing_plans",
								})
							}
						>
							<Trans>Contact sales</Trans>
						</a>
					</Button>
				</div>
			</div>
			{canChangePlan === false && (
				<p className="text-sm text-muted-foreground">
					{onFreePlan ? (
						<Trans>
							Only an organization owner can change the plan. Ask yours to
							upgrade.
						</Trans>
					) : (
						<Trans>Only an organization owner can change the plan.</Trans>
					)}
				</p>
			)}
		</div>
	);
}
