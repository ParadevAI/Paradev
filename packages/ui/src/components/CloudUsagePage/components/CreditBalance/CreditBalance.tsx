"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { useFormat } from "@superset/i18n/react";
import { type GbHourPack, PLAN_PRICE_CURRENCY } from "@superset/shared/billing";
import { Check } from "lucide-react";
import { useState } from "react";
import { Button } from "../../../ui/button";
import { toast } from "../../../ui/sonner";
import { AutoTopupDialog } from "./components/AutoTopupDialog";
import { BuyGbHoursDialog } from "./components/BuyGbHoursDialog";
import { DEFAULT_TOPUP, PRICE_FORMAT } from "./constants";

interface CreditBalanceProps {
	organizationId: string;
	pack: GbHourPack;
	autoTopup: {
		enabled: boolean;
		thresholdGbMinutes: number;
		quantityGbMinutes: number;
	} | null;
	/** `billing.cloudUsage`'s `bought.remainingUsd`, priced on the server. */
	boughtUsd: number;
	/** `billing.cloudUsage`'s `creditsUsd`, priced on the server. */
	creditsUsd: {
		autoTopup: { thresholdUsd: number; amountUsd: number } | null;
	} | null;
	/** Owners see the buttons; anyone else sees the balance only. */
	canBuy: boolean;
	isBuyOpen: boolean;
	onBuyOpenChange: (open: boolean) => void;
	/** The app's auth client call to a billing endpoint. */
	post: (path: string, body: Record<string, unknown>) => Promise<unknown>;
	/** Refetches the app's billing queries after a change. */
	refresh: () => Promise<unknown>;
}

interface TopupSettings {
	enabled: boolean;
	thresholdGbHours: number;
	gbHours: number;
}

export function CreditBalance({
	organizationId,
	pack,
	autoTopup,
	boughtUsd,
	creditsUsd,
	canBuy,
	isBuyOpen,
	onBuyOpenChange,
	post,
	refresh,
}: CreditBalanceProps) {
	const { t } = useLingui();
	const { formatNumber, formatCurrency } = useFormat();
	const [isTopupOpen, setIsTopupOpen] = useState(false);
	const [topup, setTopup] = useState<TopupSettings>(
		autoTopup
			? {
					enabled: autoTopup.enabled,
					thresholdGbHours: Math.round(autoTopup.thresholdGbMinutes / 60),
					gbHours: Math.round(autoTopup.quantityGbMinutes / 60),
				}
			: { enabled: false, ...DEFAULT_TOPUP },
	);

	const price = (value: number) =>
		formatCurrency(
			value,
			PLAN_PRICE_CURRENCY,
			Number.isInteger(value) ? PRICE_FORMAT : undefined,
		);
	const savedTopup = creditsUsd?.autoTopup;
	const threshold = savedTopup && price(savedTopup.thresholdUsd);
	const amount = savedTopup && price(savedTopup.amountUsd);

	const buy = async (gbHours: number) => {
		const bought = formatNumber(gbHours);
		await post("/autumn/buyGbHours", { organizationId, gbHours });
		toast.success(t`Added ${bought} GB-hours.`);
		await refresh();
	};

	const saveTopup = async (next: TopupSettings) => {
		const previous = topup;
		setTopup(next);
		try {
			await post(
				"/autumn/setAutoTopup",
				next.enabled
					? {
							organizationId,
							enabled: true,
							thresholdGbHours: next.thresholdGbHours,
							gbHours: next.gbHours,
						}
					: { organizationId, enabled: false },
			);
			await refresh();
		} catch (error) {
			setTopup(previous);
			toast.error(errorMessage(error));
			throw error;
		}
	};

	return (
		<section className="space-y-2 border-t pt-4">
			<h3 className="text-sm font-medium">
				<Trans>Credit balance</Trans>
			</h3>
			<div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
				<div className="min-w-0 space-y-1">
					<div className="text-2xl font-semibold tabular-nums">
						{formatCurrency(boughtUsd, PLAN_PRICE_CURRENCY)}
					</div>
					{topup.enabled && threshold && (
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
					<BuyGbHoursDialog
						open={isBuyOpen}
						onOpenChange={onBuyOpenChange}
						pack={pack}
						onBuy={buy}
					/>
					<AutoTopupDialog
						open={isTopupOpen}
						onOpenChange={setIsTopupOpen}
						pack={pack}
						initial={topup}
						isEnabled={topup.enabled}
						onSave={(settings) => saveTopup({ ...settings, enabled: true })}
						onTurnOff={() => saveTopup({ ...topup, enabled: false })}
					/>
				</>
			)}
		</section>
	);
}
