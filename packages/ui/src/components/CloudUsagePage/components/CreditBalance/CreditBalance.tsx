"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { useFormat } from "@superset/i18n/react";
import { PLAN_PRICE_CURRENCY } from "@superset/shared/billing";
import type { CreditQuote } from "@superset/shared/cloud-usage-api";
import { Check } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "../../../ui/button";
import { toast } from "../../../ui/sonner";
import { AutoTopupDialog, type TopupUsd } from "./components/AutoTopupDialog";
import { BuyCreditsDialog } from "./components/BuyCreditsDialog";
import { PRICE_FORMAT } from "./constants";

interface CreditBalanceProps {
	organizationId: string;
	/** `billing.cloudUsage`'s `bought.remainingUsd`. */
	boughtUsd: number;
	/** `billing.cloudUsage`'s `creditsUsd`. */
	creditsUsd: {
		purchasePresetsUsd: number[];
		purchaseMinUsd: number;
		purchaseMaxUsd: number;
		autoTopupThresholdMinUsd: number;
		autoTopupThresholdMaxUsd: number;
		autoTopupDefaultUsd: { thresholdUsd: number; amountUsd: number };
		autoTopup: {
			enabled: boolean;
			thresholdUsd: number;
			amountUsd: number;
		} | null;
	};
	canBuy: boolean;
	isBuyOpen: boolean;
	onBuyOpenChange: (open: boolean) => void;
	/** The buy dialog leaves the payment row out without one. */
	paymentMethod: ReactNode;
	onEditPaymentMethod: () => void;
	/** `billing.creditQuote`. */
	quote: (usd: number) => Promise<CreditQuote>;
	/** The app's auth client call to a billing endpoint. */
	post: (path: string, body: Record<string, unknown>) => Promise<unknown>;
	/** Refetches the app's billing queries after a change. */
	refresh: () => Promise<unknown>;
}

export function CreditBalance({
	organizationId,
	boughtUsd,
	creditsUsd,
	canBuy,
	isBuyOpen,
	onBuyOpenChange,
	paymentMethod,
	onEditPaymentMethod,
	quote,
	post,
	refresh,
}: CreditBalanceProps) {
	const { t } = useLingui();
	const { formatCurrency } = useFormat();
	const [isTopupOpen, setIsTopupOpen] = useState(false);

	const price = (value: number) =>
		formatCurrency(
			value,
			PLAN_PRICE_CURRENCY,
			Number.isInteger(value) ? PRICE_FORMAT : undefined,
		);
	const saved = creditsUsd.autoTopup;
	const threshold = saved && price(saved.thresholdUsd);
	const amount = saved && price(saved.amountUsd);

	const buy = async (usd: number) => {
		const added = price(usd);
		await post("/autumn/buyGbHours", { organizationId, usd });
		toast.success(t`Added ${added} of credits.`);
		await refresh();
	};

	const saveTopup = async (
		body: { enabled: false } | ({ enabled: true } & TopupUsd),
	) => {
		try {
			await post("/autumn/setAutoTopup", { organizationId, ...body });
			await refresh();
		} catch (error) {
			toast.error(errorMessage(error));
			throw error;
		}
	};

	return (
		<section className="space-y-2 border-t pt-6">
			<h3 className="text-sm font-medium">
				<Trans>Credit balance</Trans>
			</h3>
			<div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
				<div className="min-w-0 space-y-1">
					<div className="text-2xl font-semibold tabular-nums">
						{formatCurrency(boughtUsd, PLAN_PRICE_CURRENCY)}
					</div>
					{saved?.enabled && (
						<p className="flex items-start gap-1.5 text-sm text-muted-foreground">
							<Check className="mt-0.5 size-4 shrink-0" aria-hidden />
							<Trans>
								When the whole balance (allowance and credits) falls below{" "}
								{threshold}, add {amount}.
							</Trans>
						</p>
					)}
				</div>
				{canBuy && (
					<div className="flex shrink-0 items-center gap-2">
						<Button
							size="sm"
							variant="secondary"
							onClick={() => setIsTopupOpen(true)}
						>
							<Trans>Auto top-up</Trans>
						</Button>
						<Button size="sm" onClick={() => onBuyOpenChange(true)}>
							<Trans>Buy credits</Trans>
						</Button>
					</div>
				)}
			</div>
			{canBuy && (
				<>
					<BuyCreditsDialog
						open={isBuyOpen}
						onOpenChange={onBuyOpenChange}
						boughtUsd={boughtUsd}
						presetsUsd={creditsUsd.purchasePresetsUsd}
						minUsd={creditsUsd.purchaseMinUsd}
						maxUsd={creditsUsd.purchaseMaxUsd}
						paymentMethod={paymentMethod}
						onEditPaymentMethod={onEditPaymentMethod}
						quote={quote}
						onBuy={buy}
					/>
					<AutoTopupDialog
						open={isTopupOpen}
						onOpenChange={setIsTopupOpen}
						initial={saved ?? creditsUsd.autoTopupDefaultUsd}
						thresholdRangeUsd={{
							min: creditsUsd.autoTopupThresholdMinUsd,
							max: creditsUsd.autoTopupThresholdMaxUsd,
						}}
						amountRangeUsd={{
							min: creditsUsd.purchaseMinUsd,
							max: creditsUsd.purchaseMaxUsd,
						}}
						isEnabled={saved?.enabled ?? false}
						quote={quote}
						onSave={(settings) => saveTopup({ enabled: true, ...settings })}
						onTurnOff={() => saveTopup({ enabled: false })}
					/>
				</>
			)}
		</section>
	);
}
