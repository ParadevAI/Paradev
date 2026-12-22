"use client";

import { Trans } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { PLAN_PRICE_CURRENCY } from "@superset/shared/billing";
import type { CreditQuote } from "@superset/shared/cloud-usage-api";
import { useEffect, useState } from "react";
import { Button } from "../../../../../ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "../../../../../ui/dialog";
import { PRICE_FORMAT } from "../../constants";
import { useCreditQuote } from "../../hooks/useCreditQuote";
import { useReturnFocus } from "../../hooks/useReturnFocus";
import { DollarField } from "../DollarField";

export interface TopupUsd {
	thresholdUsd: number;
	amountUsd: number;
}

interface Range {
	min: number;
	max: number;
}

interface AutoTopupDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	initial: TopupUsd;
	thresholdRangeUsd: Range;
	amountRangeUsd: Range;
	isEnabled: boolean;
	quote: (usd: number) => Promise<CreditQuote>;
	onSave: (settings: TopupUsd) => Promise<void>;
	onTurnOff: () => Promise<void>;
}

export function AutoTopupDialog({
	open,
	onOpenChange,
	initial,
	thresholdRangeUsd,
	amountRangeUsd,
	isEnabled,
	quote,
	onSave,
	onTurnOff,
}: AutoTopupDialogProps) {
	const { formatCurrency } = useFormat();
	const short = (value: number) =>
		formatCurrency(value, PLAN_PRICE_CURRENCY, PRICE_FORMAT);
	const [thresholdText, setThresholdText] = useState("");
	const [amountText, setAmountText] = useState("");
	const [isSaving, setIsSaving] = useState(false);
	const returnFocus = useReturnFocus({ dismissible: !isSaving });

	useEffect(() => {
		if (!open) return;
		setThresholdText(initial.thresholdUsd.toFixed(2));
		setAmountText(initial.amountUsd.toFixed(2));
	}, [open, initial.thresholdUsd, initial.amountUsd]);

	const [threshold, settleThreshold] = useCreditQuote(thresholdText, quote);
	const [amount, settleAmount] = useCreditQuote(amountText, quote);
	const thresholdUsd = threshold?.thresholdUsd ?? null;
	const amountUsd = amount?.purchaseUsd ?? null;

	const run = async (action: () => Promise<void>) => {
		setIsSaving(true);
		const done = await action().then(
			() => true,
			() => false,
		);
		setIsSaving(false);
		if (done) onOpenChange(false);
	};

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => !isSaving && onOpenChange(next)}
		>
			<DialogContent
				className="sm:max-w-md"
				aria-describedby={undefined}
				{...returnFocus}
			>
				<DialogHeader>
					<DialogTitle>
						<Trans>Auto top-up</Trans>
					</DialogTitle>
				</DialogHeader>
				<DollarField
					label={<Trans>When the whole balance falls below</Trans>}
					text={thresholdText}
					onTextChange={setThresholdText}
					onBlur={() => {
						if (thresholdUsd !== null)
							setThresholdText(settleThreshold(thresholdUsd));
					}}
					minimum={short(thresholdRangeUsd.min)}
					maximum={short(thresholdRangeUsd.max)}
					invalid={
						thresholdText.trim() !== "" &&
						threshold !== undefined &&
						thresholdUsd === null
					}
				/>
				<DollarField
					label={<Trans>Buy this amount</Trans>}
					text={amountText}
					onTextChange={setAmountText}
					onBlur={() => {
						if (amountUsd !== null) setAmountText(settleAmount(amountUsd));
					}}
					minimum={short(amountRangeUsd.min)}
					maximum={short(amountRangeUsd.max)}
					invalid={
						amountText.trim() !== "" &&
						amount !== undefined &&
						amountUsd === null
					}
				/>
				<DialogFooter>
					{isEnabled && (
						<Button
							variant="outline"
							className="sm:mr-auto"
							disabled={isSaving}
							onClick={() => void run(onTurnOff)}
						>
							<Trans>Turn off</Trans>
						</Button>
					)}
					<Button
						variant="outline"
						onClick={() => onOpenChange(false)}
						disabled={isSaving}
					>
						<Trans>Cancel</Trans>
					</Button>
					<Button
						disabled={thresholdUsd === null || amountUsd === null || isSaving}
						onClick={() => {
							if (thresholdUsd === null || amountUsd === null) return;
							void run(() => onSave({ thresholdUsd, amountUsd }));
						}}
					>
						{isEnabled ? <Trans>Update</Trans> : <Trans>Save</Trans>}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
