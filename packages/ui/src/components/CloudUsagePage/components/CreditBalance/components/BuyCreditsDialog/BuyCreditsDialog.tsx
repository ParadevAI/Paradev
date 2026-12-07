"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { useFormat } from "@superset/i18n/react";
import { PLAN_PRICE_CURRENCY } from "@superset/shared/billing";
import type { CreditQuote } from "@superset/shared/cloud-usage-api";
import { ExternalLink } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { Button } from "../../../../../ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "../../../../../ui/dialog";
import { Label } from "../../../../../ui/label";
import { toast } from "../../../../../ui/sonner";
import { Spinner } from "../../../../../ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "../../../../../ui/toggle-group";
import { PRICE_FORMAT } from "../../constants";
import { useCreditQuote } from "../../hooks/useCreditQuote";
import { useReturnFocus } from "../../hooks/useReturnFocus";
import { DollarField } from "../DollarField";

interface BuyCreditsDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	boughtUsd: number;
	presetsUsd: number[];
	minUsd: number;
	maxUsd: number;
	paymentMethod: ReactNode;
	onEditPaymentMethod: () => void;
	quote: (usd: number) => Promise<CreditQuote>;
	onBuy: (usd: number) => Promise<void>;
}

export function BuyCreditsDialog({
	open,
	onOpenChange,
	boughtUsd,
	presetsUsd,
	minUsd,
	maxUsd,
	paymentMethod,
	onEditPaymentMethod,
	quote,
	onBuy,
}: BuyCreditsDialogProps) {
	const { t } = useLingui();
	const { formatCurrency } = useFormat();
	const [choice, setChoice] = useState<number | "other">(
		presetsUsd[1] ?? presetsUsd[0] ?? "other",
	);
	const [text, setText] = useState("");
	const [isBuying, setIsBuying] = useState(false);
	const returnFocus = useReturnFocus({ dismissible: !isBuying });

	const short = (value: number) =>
		formatCurrency(value, PLAN_PRICE_CURRENCY, PRICE_FORMAT);
	const exact = (value: number) => formatCurrency(value, PLAN_PRICE_CURRENCY);
	const [other, settle] = useCreditQuote(choice === "other" ? text : "", quote);
	const amount = choice === "other" ? (other?.purchaseUsd ?? null) : choice;
	const minimum = short(minUsd);
	const total = amount === null ? "" : short(amount);

	const buy = async (event: FormEvent) => {
		event.preventDefault();
		if (amount === null) return;
		setIsBuying(true);
		try {
			await onBuy(amount);
			onOpenChange(false);
		} catch (error) {
			toast.error(errorMessage(error));
		} finally {
			setIsBuying(false);
		}
	};

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => !isBuying && onOpenChange(next)}
		>
			<DialogContent
				className="gap-5 sm:max-w-lg"
				aria-describedby={undefined}
				showCloseButton={!isBuying}
				{...returnFocus}
			>
				<form className="contents" onSubmit={buy}>
					<DialogHeader>
						<DialogTitle>
							<Trans>Buy credits</Trans>
						</DialogTitle>
					</DialogHeader>
					<div className="flex items-baseline justify-between gap-4 text-sm">
						<span className="text-muted-foreground">
							<Trans>Remaining balance</Trans>
						</span>
						<span className="font-medium tabular-nums">{exact(boughtUsd)}</span>
					</div>
					<div className="space-y-2">
						<Label>
							<Trans>Amount</Trans>
						</Label>
						<ToggleGroup
							type="single"
							variant="outline"
							spacing={2}
							className="grid w-full grid-cols-5"
							value={String(choice)}
							onValueChange={(next) =>
								next && setChoice(next === "other" ? "other" : Number(next))
							}
							aria-label={t`Amount`}
							disabled={isBuying}
						>
							{presetsUsd.map((usd) => (
								<ToggleGroupItem
									key={usd}
									value={String(usd)}
									className="h-auto w-full px-1 py-3 text-sm font-medium tabular-nums"
								>
									{short(usd)}
								</ToggleGroupItem>
							))}
							<ToggleGroupItem
								value="other"
								className="h-auto w-full px-1 py-3 text-sm font-medium"
							>
								<Trans context="amount">Other</Trans>
							</ToggleGroupItem>
						</ToggleGroup>
						{choice === "other" && (
							<div className="pt-1">
								<DollarField
									label={<Trans>Other amount</Trans>}
									aside={
										<span className="text-muted-foreground tabular-nums">
											<Trans>Minimum {minimum}</Trans>
										</span>
									}
									text={text}
									onTextChange={setText}
									onBlur={() => {
										if (other?.purchaseUsd != null)
											setText(settle(other.purchaseUsd));
									}}
									autoFocus
									disabled={isBuying}
									minimum={minimum}
									maximum={short(maxUsd)}
									invalid={
										text.trim() !== "" &&
										other !== undefined &&
										other?.purchaseUsd == null
									}
								/>
							</div>
						)}
					</div>
					<div className="space-y-2 rounded-md border bg-muted/40 p-3 text-sm">
						<div className="flex justify-between gap-4">
							<span>
								<Trans>Credits</Trans>
							</span>
							<span className="tabular-nums">
								{amount === null ? "—" : exact(amount)}
							</span>
						</div>
						<div className="flex justify-between gap-4 border-t pt-2 font-medium">
							<span>
								<Trans>Total due</Trans>
							</span>
							<span className="tabular-nums">
								{amount === null ? "—" : exact(amount)}
							</span>
						</div>
					</div>
					{paymentMethod && (
						<div className="flex items-center gap-2 text-sm">
							<span className="min-w-0 flex-1 truncate">{paymentMethod}</span>
							<Button
								type="button"
								variant="link"
								size="sm"
								className="h-auto shrink-0 p-0 has-[>svg]:px-0"
								onClick={onEditPaymentMethod}
							>
								<Trans>Edit</Trans>
								<ExternalLink aria-hidden />
							</Button>
						</div>
					)}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => onOpenChange(false)}
							disabled={isBuying}
						>
							<Trans>Cancel</Trans>
						</Button>
						<Button type="submit" disabled={amount === null || isBuying}>
							{isBuying ? (
								<>
									<Spinner aria-hidden />
									<Trans>Buying…</Trans>
								</>
							) : amount === null ? (
								<Trans>Buy credits</Trans>
							) : (
								<Trans>Buy {total} of credits</Trans>
							)}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
