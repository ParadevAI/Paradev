"use client";

import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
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
import { Fragment, type ReactNode } from "react";
import { HiCheck, HiMinus } from "react-icons/hi2";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";

export type PlanCardAction = "current" | "upgrade" | "contact";

type PlanCardText =
	| { monthly: MessageDescriptor; yearly: MessageDescriptor }
	| MessageDescriptor;

type PlanCardData = {
	id: string;
	name: MessageDescriptor | string;
	family?: PlanFamily;
	price: PlanCardText | "seat";
	priceNote?: PlanCardText;
	billingText?: PlanCardText;
};

type PlanCell =
	| { kind: "status"; label: string; current?: boolean }
	| {
			kind: "action";
			action: "upgrade" | "contact";
			variant: "default" | "outline";
			label: string;
	  };

const LABEL_COLUMN_WIDTH = 140;
const PLAN_COLUMN_MIN_WIDTH = 136;

const nonBreaking = (text: string) => text.replaceAll(" ", "\u00a0");

const BILLED_MONTHLY = msg({ message: "Billed monthly" });
const BILLED_YEARLY = msg({ message: "Billed yearly" });

const FREE_CARD: PlanCardData = {
	id: "free",
	name: msg({ message: "Free" }),
	price: msg({ message: "$0" }),
	priceNote: msg({
		message: "per user/month",
	}),
};

const ENTERPRISE_CARD: PlanCardData = {
	id: "enterprise",
	name: msg({
		message: "Enterprise",
	}),
	price: msg({ message: "Custom" }),
	billingText: BILLED_YEARLY,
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
	/** Null until membership loads. */
	canChangePlan: boolean | null;
	isUpgrading: boolean;
	highlightedFamily?: string | null;
	onAction: (action: PlanCardAction, family: PlanFamily | undefined) => void;
	currentPlanAction?: ReactNode;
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
	highlightedFamily,
	onAction,
	currentPlanAction,
}: PlanComparisonProps) {
	const { t, i18n } = useLingui();
	const { formatCurrency, formatDate } = useFormat();
	const planCards = [FREE_CARD, ...catalog.map(paidCard), ENTERPRISE_CARD];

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
	const currentCard = planCards.find(
		(card) => card.id === currentColumn && card.family,
	);
	// The billing interval is unknown until the plan resolves, so an interval
	// change offered before that would be a guess the user can act on.
	const intervalChangeTo =
		currentCard &&
		canChangePlan === true &&
		!cancelAt &&
		planResolved &&
		subscribedYearly !== null &&
		yearlyFor(currentCard) !== subscribedYearly
			? yearlyFor(currentCard)
				? t({ message: "Change to Annual" })
				: t({ message: "Change to Monthly" })
			: null;

	const cellFor = (plan: PlanCardData): PlanCell | null => {
		if (plan.id === currentColumn) {
			return {
				kind: "status",
				label: t({ message: "Current plan" }),
				current: true,
			};
		}
		if (currentPlan === "enterprise") {
			return {
				kind: "status",
				label: t({ message: "Included in Enterprise" }),
			};
		}
		if (plan.id === FREE_CARD.id) {
			return cancelAt
				? {
						kind: "status",
						label: t({
							message: `Starts ${nonBreaking(formatDate(new Date(cancelAt), { dateStyle: "medium" }))}`,
						}),
					}
				: null;
		}
		if (!plan.family) {
			return {
				kind: "action",
				action: "contact",
				variant: "outline",
				label: t({ message: "Contact sales" }),
			};
		}
		if (canChangePlan !== true) return null;
		return currentPlan === "pro"
			? {
					kind: "action",
					action: "upgrade",
					variant: "outline",
					label: t({ message: "Switch plan" }),
				}
			: {
					kind: "action",
					action: "upgrade",
					variant: "default",
					label: t({ message: "Upgrade" }),
				};
	};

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
			{(catalog.some(offersYearlyDiscount) || intervalChangeTo) && (
				<div className="mb-4 flex min-h-8 flex-wrap items-center gap-2 text-sm text-muted-foreground">
					{catalog.some(offersYearlyDiscount) && (
						<>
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
						</>
					)}
					{intervalChangeTo && currentCard && (
						<Button
							size="sm"
							className="ml-2"
							disabled={isUpgrading}
							onClick={() => onAction("upgrade", currentCard.family)}
						>
							{isUpgrading ? t({ message: "Changing..." }) : intervalChangeTo}
						</Button>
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

									if (plan.id === currentColumn && currentPlanAction) {
										return (
											<div
												key={plan.id}
												className="flex min-w-0 justify-center px-3 py-3"
											>
												{currentPlanAction}
											</div>
										);
									}
									const cell = cellFor(plan);
									return (
										<div key={plan.id} className="flex min-w-0 px-3 py-3">
											{cell?.kind === "status" && (
												<div
													className={cn(
														"flex min-h-8 w-full items-center justify-center gap-1 text-center text-xs",
														cell.current
															? "font-medium text-foreground"
															: "text-muted-foreground",
													)}
												>
													{cell.current && (
														<HiCheck
															className="size-3.5 shrink-0"
															aria-hidden
														/>
													)}
													{cell.label}
												</div>
											)}
											{cell?.kind === "action" && (
												<Button
													variant={cell.variant}
													size="sm"
													title={cell.label}
													className="w-full min-w-0 px-1.5"
													disabled={cell.action === "upgrade" && isUpgrading}
													onClick={() => onAction(cell.action, plan.family)}
												>
													<span className="min-w-0 truncate">{cell.label}</span>
												</Button>
											)}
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
			{canChangePlan === false && (
				<p className="mt-3 text-sm text-muted-foreground">
					{currentPlan === "free" ? (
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
