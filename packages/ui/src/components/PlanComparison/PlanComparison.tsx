"use client";

import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatDate } from "@superset/i18n/format";
import { useFormat } from "@superset/i18n/react";
import {
	offersYearlyDiscount,
	PLAN_PRICE_CURRENCY,
	type PlanFamily,
	type PlanTier,
	seatPricePerMonth,
} from "@superset/shared/billing";
import {
	COMPARISON_SECTIONS,
	type ComparisonValue,
	comparisonValue,
	familyComparisonValues,
	type PlanColumn,
} from "@superset/shared/plan-comparison";
import { Fragment } from "react";
import { HiCheck, HiMinus } from "react-icons/hi2";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";

export type PlanCardAction = "current" | "upgrade" | "restore" | "contact";

type PlanCardText =
	| { monthly: MessageDescriptor; yearly: MessageDescriptor }
	| MessageDescriptor;

type PlanCardActionButton = {
	action: PlanCardAction;
	variant: "default" | "secondary" | "outline";
	size?: "default" | "sm";
	fullWidth?: boolean;
	align?: "center" | "start";
};

type PlanCardData = {
	id: string;
	name: MessageDescriptor | string;
	family?: PlanFamily;
	price: PlanCardText | "seat";
	priceNote?: PlanCardText;
	billingText?: PlanCardText;
	actions: Array<PlanCardActionButton & { label: MessageDescriptor }>;
};

const LABEL_COLUMN_WIDTH = 140;
const PLAN_COLUMN_MIN_WIDTH = 136;

const BILLED_MONTHLY = msg({ message: "Billed monthly" });
const BILLED_YEARLY = msg({ message: "Billed yearly" });

const FREE_CARD: PlanCardData = {
	id: "free",
	name: msg({ message: "Free" }),
	price: msg({ message: "$0" }),
	priceNote: msg({
		message: "per user/month",
	}),
	actions: [
		{
			label: msg({
				message: "Current plan",
			}),
			action: "current",
			variant: "secondary",
		},
	],
};

const ENTERPRISE_CARD: PlanCardData = {
	id: "enterprise",
	name: msg({
		message: "Enterprise",
	}),
	price: msg({ message: "Custom" }),
	billingText: BILLED_YEARLY,
	actions: [
		{
			label: msg({
				message: "Contact sales",
			}),
			action: "contact",
			variant: "outline",
		},
	],
};

function paidCard(family: PlanFamily): PlanCardData {
	const yearly = offersYearlyDiscount(family);
	return {
		id: family.family,
		name: family.name,
		family,
		price: "seat",
		priceNote: msg({
			message: "per user/month",
		}),
		billingText: yearly
			? { monthly: BILLED_MONTHLY, yearly: BILLED_YEARLY }
			: BILLED_MONTHLY,
		actions: [
			{
				label: msg({
					message: "Upgrade",
				}),
				action: "upgrade",
				variant: "default",
			},
		],
	};
}

interface PlanComparisonProps {
	catalog: PlanFamily[];
	loadFailed: boolean;
	onRetry: () => void;
	currentPlan: PlanTier;
	currentColumn: string;
	planResolved: boolean;
	cancelAt: Date | null | undefined;
	subscribedYearly: boolean | null;
	isYearly: boolean;
	onYearlyChange: (yearly: boolean) => void;
	canChangePlan: boolean;
	isUpgrading: boolean;
	isRestoring: boolean;
	highlightedFamily?: string | null;
	onAction: (action: PlanCardAction, family: PlanFamily | undefined) => void;
}

export function PlanComparison({
	catalog,
	loadFailed,
	onRetry,
	currentPlan,
	currentColumn,
	planResolved,
	cancelAt,
	subscribedYearly,
	isYearly,
	onYearlyChange,
	canChangePlan,
	isUpgrading,
	isRestoring,
	highlightedFamily,
	onAction,
}: PlanComparisonProps) {
	const { t, i18n } = useLingui();
	const { formatCurrency } = useFormat();
	const planCards = [FREE_CARD, ...catalog.map(paidCard), ENTERPRISE_CARD];
	const isAllowed = ({ action }: { action: PlanCardAction }) =>
		canChangePlan || action === "current" || action === "contact";

	const cardName = (card: PlanCardData) =>
		typeof card.name === "string" ? card.name : i18n._(card.name);

	const getValue = <T,>(value: T | { monthly: T; yearly: T }): T => {
		if (typeof value === "object" && value !== null && "monthly" in value) {
			return isYearly ? value.yearly : value.monthly;
		}
		return value as T;
	};

	const yearlyFor = (card: PlanCardData) =>
		card.family ? isYearly && offersYearlyDiscount(card.family) : isYearly;

	const getPriceLabel = (plan: PlanCardData): string => {
		if (plan.price !== "seat") return i18n._(getValue(plan.price));
		if (!plan.family) return "";
		return formatCurrency(
			seatPricePerMonth(plan.family, isYearly),
			PLAN_PRICE_CURRENCY,
			{ minimumFractionDigits: 0 },
		);
	};

	const billingNote = (plan: PlanCardData): string | null => {
		if (!plan.billingText) return null;
		const billing = getValue(plan.billingText);
		return billing === (isYearly ? BILLED_YEARLY : BILLED_MONTHLY)
			? null
			: i18n._(billing);
	};

	const familyValues = new Map(
		catalog.map((family) => [
			family.family,
			familyComparisonValues(family, i18n),
		]),
	);
	const columnFor = (plan: PlanCardData): PlanColumn =>
		plan.id === FREE_CARD.id
			? "free"
			: plan.id === ENTERPRISE_CARD.id
				? "enterprise"
				: "paid";

	const renderComparisonValue = (value: ComparisonValue | null) => {
		if (value === null || value === false) {
			return (
				<HiMinus
					className="size-4 text-muted-foreground"
					aria-label={t({ message: "Not included" })}
				/>
			);
		}

		if (value === true) {
			return (
				<HiCheck
					className="size-4 text-foreground"
					aria-label={t({ message: "Included" })}
				/>
			);
		}

		return (
			<span className="text-sm text-balance">
				{typeof value === "string" ? value : i18n._(value)}
			</span>
		);
	};

	const highlightColumnIndex = Math.max(
		1,
		planCards.findIndex((card) => card.id === currentColumn),
	);
	const highlightColumnStart = highlightColumnIndex + 2;
	const selectedColumnIndex = highlightedFamily
		? planCards.findIndex((card) => card.id === highlightedFamily)
		: -1;
	const gridStyle = {
		gridTemplateColumns: `${LABEL_COLUMN_WIDTH}px repeat(${planCards.length}, minmax(0, 1fr))`,
	};

	return (
		<div>
			{loadFailed && (
				<div className="mb-4 flex items-center gap-3 text-sm text-muted-foreground">
					<Trans>Could not load plans.</Trans>
					<Button size="sm" variant="outline" onClick={onRetry}>
						<Trans>Retry</Trans>
					</Button>
				</div>
			)}
			{catalog.some(offersYearlyDiscount) && (
				<div className="mb-4 flex items-center gap-2 text-sm text-muted-foreground">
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
			<div className="overflow-x-auto">
				<div
					className="relative"
					style={{
						minWidth:
							LABEL_COLUMN_WIDTH + planCards.length * PLAN_COLUMN_MIN_WIDTH,
					}}
				>
					<div
						className="grid pointer-events-none absolute inset-0"
						style={gridStyle}
					>
						<div
							className="bg-accent/30 border border-border/60 rounded-lg"
							style={{
								gridColumn: `${highlightColumnStart} / ${highlightColumnStart + 1}`,
								gridRow: "1 / span 2",
							}}
						/>
						{selectedColumnIndex > 0 &&
							selectedColumnIndex !== highlightColumnIndex && (
								<div
									className="rounded-lg ring-2 ring-inset ring-primary"
									style={{
										gridColumn: `${selectedColumnIndex + 2} / ${selectedColumnIndex + 3}`,
										gridRow: "1 / span 2",
									}}
								/>
							)}
					</div>
					<div className="grid relative z-10 items-start" style={gridStyle}>
						{(["plan", "cta"] as const).map((rowKey, rowIndex) => (
							<Fragment key={rowKey}>
								<div
									className={cn("px-2", rowKey === "cta" ? "py-3" : "py-2.5")}
								/>
								{planCards.map((plan) => {
									const isCurrent = currentColumn === plan.id;
									const isDowngrade =
										plan.id === "free" && currentPlan !== "free";
									const isOnEnterprise = currentPlan === "enterprise";

									let planActions: Array<
										PlanCardActionButton & { label: string }
									>;
									if (isOnEnterprise) {
										planActions = [
											{
												label: isCurrent
													? t({
															message: "Current plan",
														})
													: t({
															message: "Included in Enterprise",
														}),
												action: "current" as const,
												variant: "secondary" as const,
											},
										];
									} else if (isCurrent && cancelAt) {
										planActions = [
											{
												label: isRestoring
													? t({
															message: "Restoring...",
														})
													: t({
															message: "Restore plan",
														}),
												action: "restore" as const,
												variant: "default" as const,
											},
										];
									} else if (isCurrent && plan.family) {
										// Before the plan resolves the billing interval is unknown,
										// so an interval-change action here would be a guess the
										// user can act on. Hold at "Current plan" until it lands — and
										// equally when the row carries no readable interval.
										const intervalMatches =
											subscribedYearly === null ||
											yearlyFor(plan) === subscribedYearly;
										if (!planResolved || intervalMatches) {
											planActions = [
												{
													label: t({
														message: "Current plan",
													}),
													action: "current" as const,
													variant: "secondary" as const,
												},
											];
										} else {
											planActions = [
												{
													label: isUpgrading
														? t({
																message: "Changing...",
															})
														: yearlyFor(plan)
															? t({
																	message: "Change to Annual",
																})
															: t({
																	message: "Change to Monthly",
																}),
													action: "upgrade" as const,
													variant: "default" as const,
												},
											];
										}
									} else if (isCurrent) {
										planActions = [
											{
												label: t({
													message: "Current plan",
												}),
												action: "current" as const,
												variant: "secondary" as const,
											},
										];
									} else if (isDowngrade && cancelAt) {
										planActions = [
											{
												label: t({
													message: `Starts ${cancelAt ? formatDate(new Date(cancelAt), { dateStyle: "long" }) : ""}`,
												}),
												action: "current" as const,
												variant: "outline" as const,
											},
										];
									} else if (isDowngrade) {
										planActions = [];
									} else if (currentPlan === "pro" && plan.family) {
										planActions = [
											{
												label: isUpgrading
													? t({
															message: "Changing...",
														})
													: t({
															message: "Switch plan",
														}),
												action: "upgrade" as const,
												variant: "outline" as const,
											},
										];
									} else {
										planActions = plan.actions.map((action) => ({
											...action,
											label: i18n._(action.label),
										}));
									}

									if (rowKey === "plan") {
										return (
											<div key={plan.id} className="px-3 py-2.5">
												<div className="space-y-0.5">
													<div className="text-base font-medium">
														{cardName(plan)}
													</div>
													<div className="text-xl font-semibold leading-tight">
														{getPriceLabel(plan)}
													</div>
													{plan.priceNote && (
														<div className="text-xs text-muted-foreground">
															{i18n._(getValue(plan.priceNote))}
														</div>
													)}
													{billingNote(plan) && (
														<div className="text-xs text-muted-foreground">
															{billingNote(plan)}
														</div>
													)}
												</div>
											</div>
										);
									}

									return (
										<div key={plan.id} className="flex self-stretch px-3 py-3">
											<div className="flex w-full flex-col gap-2">
												{planActions.filter(isAllowed).map((action) => (
													<Button
														key={action.label}
														variant={action.variant}
														size={action.size ?? "sm"}
														className={cn(
															"h-auto min-h-8 flex-1 whitespace-normal px-2 py-1",
															action.fullWidth === false ? "w-fit" : "w-full",
															action.align === "center" && "self-center",
															action.align === "start" && "self-start",
														)}
														disabled={
															action.action === "current" ||
															(action.action === "upgrade" && isUpgrading)
														}
														onClick={() => onAction(action.action, plan.family)}
													>
														{action.label}
													</Button>
												))}
											</div>
										</div>
									);
								})}

								{rowIndex === 0 && (
									<>
										<div />
										<div
											className="h-px bg-border/60"
											style={{ gridColumn: "2 / -1" }}
										/>
									</>
								)}
							</Fragment>
						))}

						{COMPARISON_SECTIONS.map((section, sectionIndex) => (
							<Fragment key={section.id}>
								<div
									className="pt-6 pb-3 px-2"
									style={{ gridColumn: "1 / -1" }}
								>
									<span className="text-sm font-semibold">
										{i18n._(section.title)}
									</span>
								</div>
								<div
									className="h-px bg-border/60"
									style={{ gridColumn: "1 / -1" }}
								/>

								{section.rows.map((row, rowIndex) => {
									const isLastRow =
										sectionIndex === COMPARISON_SECTIONS.length - 1 &&
										rowIndex === section.rows.length - 1;

									return (
										<Fragment key={row.id}>
											<div className="flex items-center gap-1.5 px-2 py-2.5 text-xs text-muted-foreground">
												{i18n._(row.label)}
											</div>
											{planCards.map((plan) => (
												<div
													key={`${row.id}-${plan.id}`}
													className="flex items-center justify-start gap-2 px-3 py-2.5"
												>
													{renderComparisonValue(
														comparisonValue(
															row,
															columnFor(plan),
															plan.family &&
																familyValues.get(plan.family.family),
														),
													)}
												</div>
											))}
											{!isLastRow && (
												<div
													className="h-px bg-border/60"
													style={{ gridColumn: "1 / -1" }}
												/>
											)}
										</Fragment>
									);
								})}
							</Fragment>
						))}
					</div>
				</div>
			</div>
			{!canChangePlan && (
				<p className="mt-3 text-sm text-muted-foreground">
					<Trans>
						Only an organization owner can change the plan. Ask yours to
						upgrade.
					</Trans>
				</p>
			)}
		</div>
	);
}
